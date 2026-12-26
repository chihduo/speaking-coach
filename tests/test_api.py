import asyncio
import base64
import tomllib

import httpx
import numpy as np
import pytest

from coach.analysis import LocalCoach, Praat
from coach.models import ROOT
from coach.providers import Providers, Voice, build_providers
from coach.server import create_app


class ToneVoice:
    voices = (Voice("test", "Example", "en-US"),)

    def render(self, text, voice, speed):
        return np.sin(np.arange(32000) * 0.07) * 0.4, 16000


def test_offline_policy():
    cfg = tomllib.loads((ROOT / "config/local.example.toml").read_text())
    assert not cfg["cloud"]["enabled"] and cfg["cloud"]["session_budget_usd"] == 0
    cfg["cloud"]["enabled"] = True
    with pytest.raises(ValueError):
        build_providers(cfg)
    cfg["cloud"]["enabled"] = False
    cfg["providers"]["voice"] = "unknown"
    with pytest.raises(ValueError):
        build_providers(cfg)


def test_provider_and_input_boundaries():
    async def check():
        providers = Providers(ToneVoice(), Praat(), LocalCoach(), "test", 1.0)
        app = create_app(providers)
        transport = httpx.ASGITransport(app=app)
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8765") as client,
        ):
            sentence = {"text": "A quiet walk.", "voice": "test", "speed": 1}
            ref = await client.post("/api/reference", json=sentence)
            assert ref.status_code == 200, ref.text
            assert ref.headers["cache-control"] == "no-store"
            data = ref.json()
            assert "A quiet walk" not in ref.text
            pcm = base64.b64decode(data["audio"])[44:]
            attempt = {
                "reference": data["profile"]["summary"],
                "pcm": base64.b64encode(pcm).decode(),
            }
            outcome = await client.post("/api/take", json=attempt)
            assert outcome.status_code == 200, outcome.text
            assert outcome.json()["cue"]["focus"] == "match"
            assert "audio" not in outcome.json()
            for patch in [{"speed": 0.1}, {"text": "x" * 241}, {"voice": "missing"}, {"text": " "}]:
                invalid = await client.post("/api/reference", json=sentence | patch)
                assert invalid.status_code == 422
            # A long line of original speech must work throughout practice.
            transcript = {"voice": "original", "speed": 1, "text": "word " * 96}
            source = transcript | {"pcm": attempt["pcm"]}
            original = await client.post("/api/original", json=source)
            assert original.status_code == 200
            scored = await client.post("/api/take", json=attempt | {"sentence": transcript})
            assert scored.status_code == 200
            too_long = source | {"text": "x" * 481}
            assert (await client.post("/api/original", json=too_long)).status_code == 422
            for invalid in ["AAAA", "??", base64.b64encode(bytes(32000)).decode()]:
                response = await client.post("/api/take", json=attempt | {"pcm": invalid})
                assert response.status_code == 422
            assert (await client.post("/api/take", content="")).status_code == 415
            assert (
                await client.post("/api/reference", json={"text": "a" * 5000})
            ).status_code == 413
            for headers in [
                {"origin": "https://other.example"},
                {"origin": "null"},
                {"origin": "null", "x-coach-client": "invalid"},
            ]:
                blocked = await client.post("/api/reference", json=sentence, headers=headers)
                assert blocked.status_code == 403
                assert "access-control-allow-origin" not in blocked.headers
            assert (
                await client.get("/api/settings", headers={"Host": "unexpected.example"})
            ).status_code == 400

    asyncio.run(check())


def test_optional_word_provider(monkeypatch, caplog):
    from coach.providers import LOCAL

    cfg = tomllib.loads((ROOT / "config/local.example.toml").read_text())
    monkeypatch.setitem(LOCAL["voice"], "kokoro-onnx", ToneVoice)

    class Unavailable:
        locales = ("en-US",)

        def align(self, samples, rate, text):
            raise ValueError(text)

        def assess(self, samples, rate, text):
            raise RuntimeError(text)

    def missing_model():
        raise RuntimeError("missing model")

    monkeypatch.setitem(LOCAL["pronunciation"], "pronunciada", missing_model)
    providers = build_providers(cfg)
    assert providers.pronunciation is None and providers.pronunciation_unavailable
    monkeypatch.setitem(LOCAL["pronunciation"], "pronunciada", Unavailable)

    async def check():
        app = create_app(build_providers(cfg))
        transport = httpx.ASGITransport(app=app)
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=transport, base_url="http://127.0.0.1:8765"
            ) as client,
        ):
            assert (await client.get("/api/settings")).json()["pronunciation"]
            sentence = {"text": "Private practice.", "voice": "test", "speed": 1}
            data = (await client.post("/api/reference", json=sentence)).json()
            assert "words" not in data
            attempt = {
                "sentence": sentence,
                "reference": data["profile"]["summary"],
                "pcm": base64.b64encode(base64.b64decode(data["audio"])[44:]).decode(),
            }
            result = (await client.post("/api/take", json=attempt)).json()
            assert result["cue"]["focus"] == "match"
            assert result["pronunciation"]["status"] == "unavailable"
            assert sentence["text"] not in caplog.text
            attempt["sentence"]["voice"] = "unknown"
            assert (await client.post("/api/take", json=attempt)).status_code == 422

    asyncio.run(check())
    cfg["providers"]["pronunciation"] = "off"
    providers = build_providers(cfg)
    assert providers.pronunciation is None and not providers.pronunciation_unavailable
    cfg["providers"]["pronunciation"] = "unknown"
    with pytest.raises(ValueError):
        build_providers(cfg)
