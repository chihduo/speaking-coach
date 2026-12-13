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
