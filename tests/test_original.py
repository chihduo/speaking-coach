import asyncio
import base64
import io
import wave

import httpx
import numpy as np
import pytest

from coach.analysis import LocalCoach, Praat
from coach.original import TimedWord, change_speed
from coach.providers import Providers
from coach.server import create_app


class SilentSpeaker:
    voices = ()

    def render(self, *args):
        pytest.fail("Unexpected synthesis for original audio")


class Recognizer:
    def transcribe(self, samples):
        assert len(samples) == 32000
        return [TimedWord("Welcome.", 0.5, 1.25)]


class Alignment:
    locales = ("en-US",)

    def align(self, samples, rate, text):
        assert rate == 16000 and text == "Welcome."
        return [TimedWord(text, 0.53, 1.23)]

    def assess(self, samples, rate, text):
        assert rate == 16000 and text == "Welcome."
        return {"status": "ready"}


def tone():
    return (np.sin(np.arange(32000) * (2 * np.pi * 175 / 16000)) * 12000).astype("<i2")


def test_original_audio_flow_and_privacy(caplog):
    async def check():
        provider = Providers(
            SilentSpeaker(),
            Praat(),
            LocalCoach(),
            "unused",
            1.0,
            pronunciation=Alignment(),
            transcription=Recognizer(),
        )
        app = create_app(provider)
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1"
            ) as client,
        ):
            assert (await client.get("/api/settings")).json()["transcription"]
            pcm = base64.b64encode(tone()).decode()
            transcript = await client.post("/api/transcribe", json={"pcm": pcm})
            assert transcript.json() == {
                "words": [{"text": "Welcome.", "start": 0.5, "end": 1.25}]
            }
            assert transcript.headers["cache-control"] == "no-store"
            sentence = {"voice": "original", "speed": 1, "text": "Welcome."}
            result = await client.post("/api/original", json={**sentence, "pcm": pcm})
            source = result.json()
            with wave.open(io.BytesIO(base64.b64decode(source["audio"]))) as wav:
                assert wav.getframerate() == 16000
                np.testing.assert_allclose(
                    np.frombuffer(wav.readframes(32000), dtype="<i2"), tone(), atol=1
                )
            assert source["words"][0]["start"] == 0.53
            take = await client.post(
                "/api/take",
                json={
                    "pcm": pcm,
                    "sentence": sentence,
                    "reference": source["profile"]["summary"],
                },
            )
            assert take.json()["pronunciation"]["status"] == "ready"
            assert take.json()["cue"]["focus"] == "match"
            for url in ("/api/original", "/api/transcribe"):
                for raw in ("?", "AQ=="):
                    assert (
                        await client.post(url, json={**sentence, "pcm": raw})
                    ).status_code == 422
                assert (
                    await client.post(
                        url,
                        json={"pcm": pcm},
                        headers={"origin": "https://other.example"},
                    )
                ).status_code == 403
                assert (
                    await client.post(
                        url, json={"pcm": pcm}, headers={"origin": "null"}
                    )
                ).status_code == 403
                assert (
                    await client.post(url, json={"pcm": "A" * 2_000_001})
                ).status_code == 413
            silence = base64.b64encode(bytes(32000)).decode()
            assert (
                await client.post("/api/transcribe", json={"pcm": silence})
            ).json() == {"words": []}
            assert (
                await client.post("/api/original", json={**sentence, "pcm": silence})
            ).status_code == 422

            def fail(samples):
                raise RuntimeError("private audio details")

            provider.transcription.transcribe = fail
            error = await client.post("/api/transcribe", json={"pcm": pcm})
            assert error.status_code == 503
            assert "private audio details" not in caplog.text + error.text
            provider.transcription = None
            assert not (await client.get("/api/settings")).json()["transcription"]
            assert (
                await client.post("/api/transcribe", json={"pcm": pcm})
            ).status_code == 503
            assert (
                await client.post("/api/original", json={**sentence, "pcm": pcm})
            ).status_code == 200

    asyncio.run(check())


@pytest.mark.parametrize("speed", [0.7, 1.0, 1.2])
def test_original_speed_preserves_pitch(speed):
    samples = tone().astype(np.float32) / 32768
    adjusted = change_speed(samples, speed)
    assert len(adjusted) == pytest.approx(len(samples) / speed, rel=0.03)
    frequencies = np.fft.rfftfreq(len(adjusted), 1 / 16000)
    assert frequencies[np.argmax(np.abs(np.fft.rfft(adjusted)))] == pytest.approx(
        175, abs=1
    )
