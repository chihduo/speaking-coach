"""Speech requests are stateless. Optional owner sync uses separate routes."""

import base64
import binascii
import io
import ipaddress
import logging
import os
import secrets
import subprocess
import wave
from contextlib import asynccontextmanager
from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import ending, spark, sync, youtube
from .analysis import BadTake, Summary
from .desktop import portable_html
from .models import ROOT
from .original import change_speed
from .pronunciation import Review
from .providers import Providers, build_providers

ORIGINAL = "original"


class ScriptText(BaseModel):
    # Timed transcripts are bounded by the audio length as well as text.
    text: str = Field(min_length=1, max_length=480)

    @field_validator("text")
    @classmethod
    def readable(cls, value):
        if not any(c.isascii() and c.isalnum() for c in value):
            raise ValueError("Use an English sentence")
        return " ".join(value.split())


class Sentence(ScriptText):
    voice: str = Field(max_length=60)
    speed: float = Field(ge=0.65, le=1.25, allow_inf_nan=False)


class GeneratedSentence(Sentence):
    # Keep the existing synthesis budget for typed scripts.
    text: str = Field(min_length=1, max_length=240)


class Audio(BaseModel):
    pcm: str = Field(min_length=1, max_length=1_920_000)

    def samples(self):
        try:
            raw = base64.b64decode(self.pcm, validate=True)
            return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768
        except (binascii.Error, ValueError):
            raise HTTPException(422, "Invalid audio. Try another recording.") from None


class Completion(Audio, ScriptText):
    # Older clients ask only for a stop decision.
    feedback: Literal["preview", "ending"] | None = None


class Original(Audio, Sentence):
    voice: str = Field(default=ORIGINAL, pattern="^original$")


class Attempt(Audio):
    sparkSounds: bool = Field(default=False, strict=True)
    reference: Summary
    previous: Summary | None = None
    sentence: Sentence | None = None


def wav_data(audio: np.ndarray, rate: int) -> str:
    stream = io.BytesIO()
    with wave.open(stream, "wb") as file:
        file.setparams((1, 2, rate, 0, "NONE", "NONE"))
        file.writeframes((audio.clip(-1, 1) * 32767).astype("<i2").tobytes())
    return base64.b64encode(stream.getvalue()).decode("ascii")


def create_app(providers: Providers | None = None):
    @asynccontextmanager
    async def lifespan(app):
        app.state.providers = providers or build_providers()
        yield

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    hosts = ["127.0.0.1", "localhost"] + os.environ.get("COACH_HOSTS", "").split(",")
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=[h for h in hosts if h])

    # Only a client downloaded from this running instance can call the API
    # from a local file. Ordinary web requests remain same-origin.
    desktop_key = secrets.token_urlsafe(32)
    audio_paths = {"/api/completion", "/api/take", "/api/transcribe", "/api/original"}
    paths = {"/api/settings", "/api/reference", "/api/youtube", *audio_paths}
    paths.update({"/api/daily", "/api/daily/lesson", "/api/daily/thumbnail"})
    paths.update(
        {"/api/playlists", "/api/playlists/lesson", "/api/playlists/thumbnail"}
    )

    @app.get("/microphone.html")
    def download(request: Request):
        # Construct the address from our bound socket, never from the Host header.
        address, port = request.scope["server"]
        endpoint = f"http://{ipaddress.IPv4Address(address)}:{int(port)}"
        return HTMLResponse(
            portable_html(ROOT / "dist", endpoint, desktop_key),
            headers={
                "Content-Disposition": 'attachment; filename="Speaking-Coach.html"',
            },
        )

    @app.middleware("http")
    async def private_session(request: Request, call_next):
        origin = request.headers.get("origin")
        desktop = origin == "null" and request.url.path in paths
        if desktop:
            if request.method == "OPTIONS":
                return Response(
                    status_code=204,
                    headers={
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Allow-Headers": "content-type, x-coach-client",
                        "Access-Control-Allow-Methods": "GET, POST",
                        "Access-Control-Max-Age": "600",
                    },
                )
            key = request.headers.get("x-coach-client", "")
            if not key.isascii() or not secrets.compare_digest(key, desktop_key):
                return JSONResponse(
                    {"detail": "Download a fresh microphone version."}, status_code=403
                )
        elif origin and origin not in {
            "http://" + request.headers.get("host", ""),
            "https://" + request.headers.get("host", ""),
        }:
            return JSONResponse({"detail": "Open the coach directly."}, status_code=403)
        if request.method == "POST":
            if (
                request.headers.get("content-type", "").split(";")[0]
                != "application/json"
            ):
                return JSONResponse({"detail": "Use a JSON request."}, status_code=415)
            length = request.headers.get("content-length", "")
            limit = 2_000_000 if request.url.path in audio_paths else 4096
            if request.url.path == "/api/coach":
                limit = 8192
            if request.url.path == "/api/sync":
                limit = sync.MAX_JSON
            if not length.isdecimal() or len(length) > 9 or int(length) > limit:
                return JSONResponse(
                    {"detail": "Try a shorter clip or sentence."}, status_code=413
                )
        response = await call_next(request)
        if desktop:
            response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "Referrer-Policy": "no-referrer",
                "X-Content-Type-Options": "nosniff",
                "Permissions-Policy": "microphone=(self), camera=(), geolocation=()",
                "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; "
                "base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:",
            }
        )
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exc):
        return JSONResponse(
            {"detail": "Check the sentence length and recording settings."},
            status_code=422,
        )

    app.include_router(sync.router)

    @app.post("/api/coach")
    def coach_drill(evidence: spark.Evidence, request: Request, store: sync.OwnerStore):
        coach = getattr(request.app.state, "spark", None)
        if coach is None:
            raise HTTPException(503, "Private coaching is disabled.")
        return coach.generate(evidence)

    @app.get("/api/settings")
    def settings(request: Request):
        services = app.state.providers
        store = getattr(app.state, "sync", None)
        owner = store and store.allowed(request)
        worker = getattr(app.state, "spark", None) if owner else None
        return {
            **({"sync": store.account} if owner else {}),
            **({"spark": True} if worker else {}),
            **(
                {"sparkSounds": True}
                if getattr(worker, "phonemes", False)
                and services.pronunciation is not None
                else {}
            ),
            "voices": services.voice.voices,
            "voice": services.default_voice,
            "transcription": services.transcription is not None,
            "smartStop": (
                services.transcription is not None
                and services.pronunciation is not None
            ),
            "youtube": youtube.available(),
            "speed": services.speed,
            "pronunciation": bool(
                services.pronunciation or services.pronunciation_unavailable
            ),
        }

    @app.post("/api/youtube")
    def import_youtube(video: youtube.Video):
        return youtube.load(video)

    @app.get("/api/daily")
    def daily_playlist():
        return youtube.playlist()

    @app.get("/api/playlists")
    def playlist(module: str):
        return youtube.playlist(module)

    @app.post("/api/playlists/thumbnail")
    @app.post("/api/daily/thumbnail")
    def playlist_thumbnail(video: youtube.Video):
        return Response(youtube.thumbnail(video), media_type="image/jpeg")

    @app.post("/api/playlists/lesson")
    @app.post("/api/daily/lesson")
    def playlist_lesson(video: youtube.Video):
        return youtube.load(video, daily=True)

    @app.post("/api/transcribe")
    def transcribe(audio: Audio):
        provider = app.state.providers.transcription
        if provider is None:
            raise HTTPException(503, "Whisper is disabled on this host.")
        samples = audio.samples()
        if len(samples) < 3200 or np.max(np.abs(samples)) < 0.002:
            return {"words": []}
        try:
            return {"words": provider.transcribe(samples)}
        except Exception:  # noqa: BLE001 - provider errors can contain private content
            raise HTTPException(
                503,
                "Whisper couldn’t transcribe this clip. Check the local model installation.",
            ) from None

    @app.post("/api/original")
    def original(source: Original):
        try:
            samples = change_speed(source.samples(), source.speed)
        except (OSError, subprocess.SubprocessError):
            raise HTTPException(503, "Speed adjustment needs FFmpeg. Try 1×.") from None
        return describe_reference(samples, 16000, source.text, "en-US")

    @app.post("/api/reference")
    def reference(sentence: GeneratedSentence):
        services = app.state.providers
        voice = next((v for v in services.voice.voices if v.id == sentence.voice), None)
        if not voice:
            raise HTTPException(422, "Select an available voice.")
        try:
            samples, rate = services.voice.render(sentence.text, voice, sentence.speed)
            return describe_reference(samples, rate, sentence.text, voice.locale)
        except ValueError:
            raise HTTPException(
                422,
                "Couldn’t generate a clear example. Try a longer English phrase or another voice.",
            ) from None

    def describe_reference(samples, rate, text, locale):
        services = app.state.providers
        try:
            profile = services.acoustics.analyze(samples, rate)
        except BadTake:
            raise HTTPException(
                422,
                "No clear pitch in this sentence. Check the timing or choose another line.",
            ) from None
        response = {"audio": wav_data(samples, rate), "profile": profile}
        provider = services.pronunciation
        if provider and locale in provider.locales:
            try:
                response["words"] = provider.align(samples, rate, text)
            except Exception:  # noqa: BLE001 - optional provider failures must preserve pitch
                # Never write text, samples or provider exception details to logs.
                logging.getLogger(__name__).warning(
                    "Word timing unavailable for this reference."
                )
        return response

    @app.post("/api/completion")
    def completion(part: Completion):
        # Only the requesting recorder sees the provisional transcript.
        # No grades, storage, or logging of recognition inputs or results.
        services = app.state.providers
        reader, scorer = services.transcription, services.pronunciation
        if reader is None or scorer is None:
            raise HTTPException(503, "Smart auto-stop is unavailable.")
        samples = part.samples()
        try:
            pause = ending.speech_state(samples)
            preview = part.feedback == "preview"
            heard = (
                reader.recognize(samples)
                if pause.speech and (preview or pause.quiet)
                else ""
            )
            comparison = ending.compare(part.text, heard)
            # A partial transcript can guess an ending. Only a fresh pause
            # snapshot with a confirmed final sound can end a recording early.
            timing = (
                scorer.check_ending(samples, part.text)
                if not preview and pause.quiet and comparison.matched
                else None
            )
        except Exception:  # noqa: BLE001 - never log private speech model inputs
            raise HTTPException(503, "Couldn’t check this pause.") from None
        result = {"speech": pause.speech, "complete": bool(timing and timing.confirmed)}
        if part.feedback:
            result.update(heard=heard, matched=comparison.matched, quiet=pause.quiet)
        if part.feedback == "ending" and pause.speech:
            # Keep diagnostics out of live previews, archived takes and scores.
            if heard:
                result["mismatches"] = comparison.mismatches
            result["pause"] = {
                "quietMs": pause.quiet_ms,
                "requiredMs": ending.REQUIRED_MS,
            }
            if timing:
                result["timing"] = {
                    "status": timing.status,
                    "gapMs": timing.gap_ms,
                    "toleranceMs": ending.TOLERANCE_MS,
                }
        return result

    @app.post("/api/take")
    def assess(attempt: Attempt, request: Request):
        services = app.state.providers
        samples = attempt.samples()
        try:
            profile = services.acoustics.analyze(samples, 16000)
        except BadTake as issue:
            raise HTTPException(422, str(issue)) from None
        cue = services.coach.explain(
            attempt.reference, profile.summary, attempt.previous
        )
        response = {"profile": profile, "cue": cue}
        sentence, provider = attempt.sentence, services.pronunciation
        if sentence and services.pronunciation_unavailable:
            response["pronunciation"] = Review("unavailable")
        elif sentence and provider:
            locale = (
                "en-US"
                if sentence.voice == ORIGINAL
                else next(
                    (v.locale for v in services.voice.voices if v.id == sentence.voice),
                    None,
                )
            )
            if not locale:
                raise HTTPException(422, "Select an available voice.")
            if locale not in provider.locales:
                response["pronunciation"] = Review("unsupported")
            else:
                try:
                    options = {}
                    if attempt.sparkSounds:
                        store = getattr(app.state, "sync", None)
                        worker = getattr(app.state, "spark", None)
                        if (
                            store
                            and store.allowed(request)
                            and getattr(worker, "phonemes", False)
                        ):
                            # A lazy call keeps audio local unless eligible phones remain.
                            options["check"] = lambda: worker.recognize(
                                (samples * 32768).astype("<i2").tobytes()
                            )
                    response["pronunciation"] = provider.assess(
                        samples, 16000, sentence.text, **options
                    )
                except Exception:  # noqa: BLE001 - preserve the take on any provider failure
                    logging.getLogger(__name__).warning(
                        "Word analysis unavailable for this take."
                    )
                    response["pronunciation"] = Review("unavailable")
        return response

    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True, check_dir=False))
    return app


app = create_app()
