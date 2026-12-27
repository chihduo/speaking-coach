"""Check the SSH bridge and owner-only boundary without starting a model."""

import asyncio
import json
import subprocess
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from coach.spark import MODEL, Evidence, Spark, select_drill
from tests.test_sync import AUTH, OWNER, client, setup

BODY = {
    "mode": "take",
    "context": "everyday",
    "sentence": "I think it might rain.",
    "target": "think",
    "focus": "Practice the first sound",
    "cue": "Check the start by ear.",
    "repeat": 1,
    "sessions": 1,
}
EXERCISE = {
    "explanation": "A steady stream of air helps start the word gently.",
    "warmup": "Say think slowly, then connect it to the next word.",
    "sentences": [
        "I think so.",
        "Think about the train.",
        "What do you think he would do?",
    ],
    "check": "Replay the opening sound and compare the breath.",
}


def test_owner_and_input_boundary(tmp_path, monkeypatch):
    app = setup(tmp_path, monkeypatch)
    received = []

    def generate(evidence):
        received.append(evidence.model_dump())
        return EXERCISE

    async def check():
        async with app.router.lifespan_context(app):
            async with client(app) as c:
                assert "spark" not in (await c.get("/api/settings")).json()
                assert (await c.post("/api/coach", json=BODY)).status_code == 503
            app.state.spark = SimpleNamespace(generate=generate)
            for peer, headers in [
                ("100.100.1.2", AUTH),
                ("127.0.0.1", {}),
                ("127.0.0.1", {**AUTH, "Tailscale-User-Login": "someone@example.test"}),
                ("127.0.0.1", {"Tailscale-User-Login": OWNER, "Origin": "null"}),
            ]:
                async with client(app, peer, headers) as c:
                    assert "spark" not in (await c.get("/api/settings")).json()
                    assert (await c.post("/api/coach", json=BODY)).status_code == 403
            async with client(app) as c:
                assert (await c.get("/api/settings")).json()["spark"]
                for change in (
                    {"pcm": "no audio"},
                    {"recordings": []},
                    {"target": "; exit"},
                    {"mode": "chat"},
                    {"sentence": "x" * 481},
                ):
                    assert (
                        await c.post("/api/coach", json=BODY | change)
                    ).status_code == 422
                assert (
                    await c.post("/api/coach", json=BODY | {"cue": "x" * 8300})
                ).status_code == 413
                assert not received
                r = await c.post("/api/coach", json=BODY)
                assert r.status_code == 200 and r.json() == EXERCISE
                assert r.headers["cache-control"] == "no-store"
                assert received == [BODY]
                assert not app.state.sync.root.exists()

    asyncio.run(check())


def test_rejects_invented_assessment_and_unusable_drills(monkeypatch):
    spark = Spark("user@spark", 2223)
    for change in (
        {"check": "Your score is 9.8 out of 10."},
        {"explanation": "You pronounced think incorrectly."},
        {"sentences": ["I think so."] * 3},
        {"sentences": ["You can say it.", "The cat sat down.", "Where is home?"]},
        {"sentences": ["I think it might rain.", *EXERCISE["sentences"][1:]]},
        {"grade": 10},
    ):

        def run(*args, change=change, **kwargs):
            return SimpleNamespace(stdout=json.dumps(EXERCISE | change).encode())

        monkeypatch.setattr(subprocess, "run", run)
        with pytest.raises(HTTPException) as error:
            spark.generate(Evidence(**BODY))
        assert error.value.status_code == 502


def test_selects_fresh_lines_and_only_reuses_supplied_ipa():
    data = EXERCISE | {
        "warmup": "Let air flow for /θ/ in think.",
        "sentences": [BODY["sentence"], "I thought so.", *EXERCISE["sentences"]],
    }
    raw = json.dumps(data).encode()
    with pytest.raises(ValueError):
        select_drill(raw, Evidence(**BODY))
    result = select_drill(raw, Evidence(**(BODY | {"focus": "Try /θ/ in think"})))
    assert result.sentences == EXERCISE["sentences"]
    assert "/θ/" in result.warmup


def test_fixed_command_retry_and_timeout(tmp_path, monkeypatch):
    cfg = tmp_path / "spark.toml"
    assert Spark.configured(cfg) is None
    for broken in (
        "enabled = true",
        "enabled = xxx",
        'enabled = "false"',
        'enabled = true\nhost = "-bad"',
    ):
        cfg.write_text(broken)
        assert Spark.configured(cfg) is None
    cfg.write_text('enabled = true\nhost = "user@spark"\nport = 2223\n')
    spark = Spark.configured(cfg)
    calls = []

    def run(cmd, **kwargs):
        calls.append(cmd)
        data = json.loads(kwargs["input"])
        assert data["model"] == MODEL
        assert not data["think"] and not data["stream"]
        assert data["format"]["additionalProperties"] is False
        assert BODY["sentence"] not in " ".join(cmd)
        assert json.loads(data["messages"][1]["content"]) == BODY
        if len(calls) == 1:
            raise subprocess.TimeoutExpired(cmd, 20)
        return SimpleNamespace(
            stdout=b"{}" if len(calls) == 2 else json.dumps(EXERCISE).encode()
        )

    monkeypatch.setattr(subprocess, "run", run)
    with pytest.raises(HTTPException) as error:
        spark.generate(Evidence(**BODY))
    assert error.value.status_code == 503
    assert spark.generate(Evidence(**BODY)).model_dump() == EXERCISE
    assert len(calls) == 3 and calls[0][-2] == "user@spark"
