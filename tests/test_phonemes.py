"""Sound checks use artificial timings, an isolated HTTP app and a stub SSH worker."""

import asyncio
import base64
import json
import subprocess
from types import SimpleNamespace

import pytest

from coach.analysis import LocalCoach, Praat
from coach.phonemes import candidate, center, matches, validate_peaks
from coach.pronunciation import review
from coach.spark import Spark
from tests.test_api import ToneVoice
from tests.test_pronunciation import inputs, word
from tests.test_sync import AUTH, client, setup


def test_probable_matches_are_only_for_inconclusive_well_scored_sounds():
    assert candidate(0.5, 0.85) == "local"
    assert candidate(0.49, 0.85) == "check"
    assert candidate(0.89, 0.8) == "check"
    for p, score in [
        (0.9, 1),
        (0.1, 1),
        (None, 0.95),
        (0.8, None),
        (0.8, 0.79),
        (float("nan"), 0.99),
        (0.88, float("nan")),
        (0.75, 1.1),
    ]:
        assert candidate(p, score) is None


def test_spikes_cannot_jump_positions_or_cover_multiple_sounds():
    centers = [center(0.81, 0.81), center(0.81, 0.83)]
    assert list(matches(centers, [[40, "ð", 0.52]])) == [(None, 0), ("ð", 0.52)]
    peaks = [[7, "iː", 0.75], [10, "l", 0.82]]
    assert list(matches([0.15, 0.17, 0.21, None, 0.8], peaks)) == [
        ("i", 0.75),
        (None, 0),
        ("l", 0.82),
        (None, 0),
        (None, 0),
    ]
    assert list(matches([0.1425, 0.1625], peaks[:1])) == [(None, 0)] * 2
    assert list(matches([0.1825], peaks)) == [(None, 0)]


def test_remote_evidence_cannot_replace_a_clear_or_untimed_phone_or_change_grades():
    result, timings = inputs(word("it", 0.52), word("it", 0.99))
    for w in result.words:
        w.phones[1].score = 0.99
    result.words[1].phones[0].start = None
    probs = [0.7, 0.45, 0.7, 0.02]
    result.contrast = lambda i, j: {
        "expected": result.words[i].phones[j].ipa,
        "against": "s",
        "prob": probs[i * 2 + j],
    }
    local = review(result, timings)
    assert local.sound_check is None
    assert [s.probable for s in local.words[0].sounds] == ["local", None]
    calls = []

    def worker():
        calls.append(1)
        return [[7, "s", 0.99], [12, "θ", 0.7]]

    # Give the second word distinct timings, including one unaligned sound.
    result.words[1].phones[1].start, result.words[1].phones[1].end = 1.2, 1.3
    enhanced = review(result, timings, worker)
    assert calls == [1]
    assert enhanced.sound_check == "checked"
    assert [s.probable for w in enhanced.words for s in w.sounds] == [
        "local",
        "spark",
        None,
        None,
    ]
    assert [s.detected for w in enhanced.words for s in w.sounds] == [
        None,
        None,
        None,
        "s",
    ]
    assert enhanced.focus == local.focus
    assert [w.grade for w in enhanced.words] == [w.grade for w in local.words]
    assert [w.practice for w in enhanced.words] == [w.practice for w in local.words]
    for peaks in ([], [[12, "s", 0.999]], [[12, "θ", 0.49]], [[20, "θ", 0.95]]):
        assert review(result, timings, lambda peaks=peaks: peaks).words == local.words

    def offline():
        raise TimeoutError()

    fallback = review(result, timings, offline)
    assert fallback.words == local.words and fallback.sound_check == "unavailable"
    probs[1] = 0.97
    assert review(result, timings, worker).sound_check is None
    assert calls == [1]


@pytest.mark.parametrize(
    "peaks",
    [
        None,
        [[0, "s", 1], [0, "s", 1]],
        [[0, "θ", float("nan")]],
        [[0, "s", 1.1]],
        [[-1, "s", 0.8]],
        [[0, "", 0.7]],
        [[1, "s", 0.8]],
        [[0, "s"]],
        [[0, "s", True]],
    ],
)
def test_worker_output_is_bounded_by_the_audio(peaks):
    with pytest.raises(ValueError):
        validate_peaks(peaks, 400)


def test_private_audio_transport_is_separate_and_failures_are_local(
    tmp_path, monkeypatch
):
    cfg = tmp_path / "spark.toml"
    cfg.write_text('enabled = true\nhost = "user@spark"\n')
    pcm = bytes(800)
    assert Spark.configured(cfg).recognize(pcm) is None
    cfg.write_text(cfg.read_text() + "phonemes = true\n")
    spark = Spark.configured(cfg)
    good = [[0, "s", 0.7]]
    replies = iter([None, b"bad", b"{}", json.dumps(good).encode()])

    def run(cmd, **kw):
        assert cmd[-1] == "exec /usr/bin/python3 -I ./coach/phonemes.py"
        assert kw["input"] == pcm and kw["timeout"] <= 12
        reply = next(replies)
        if reply is None:
            raise subprocess.TimeoutExpired(cmd, 12)
        return SimpleNamespace(stdout=reply)

    monkeypatch.setattr(subprocess, "run", run)
    assert [spark.recognize(pcm) for _ in range(4)] == [None, None, None, good]


def test_spark_receives_only_pcm_on_finished_owner_takes_with_explicit_permission(
    tmp_path, monkeypatch
):
    app = setup(tmp_path, monkeypatch)
    received = []
    app.state.spark = SimpleNamespace(phonemes=True, recognize=received.append)

    def assess(samples, rate, text, *, check=None):
        if check:
            check()
        return {"status": "ready"}

    async def run():
        async with app.router.lifespan_context(app):
            providers = app.state.providers
            providers.voice = ToneVoice()
            providers.acoustics, providers.coach = Praat(), LocalCoach()
            providers.pronunciation = SimpleNamespace(locales=("en-US",), assess=assess)
            async with client(app) as c:
                assert (await c.get("/api/settings")).json()["sparkSounds"]
                sentence = {"text": "Read that.", "voice": "test", "speed": 1}
                ref = (await c.post("/api/reference", json=sentence)).json()
                raw = base64.b64decode(ref["audio"])[44:]
                attempt = {
                    "pcm": base64.b64encode(raw).decode(),
                    "sentence": sentence,
                    "reference": ref["profile"]["summary"],
                }
                for params in (
                    {},
                    {"sparkSounds": False},
                    {"sparkSounds": True, "sentence": None},
                ):
                    assert (
                        await c.post("/api/take", json=attempt | params)
                    ).status_code == 200
                assert (
                    await c.post("/api/take", json=attempt | {"sparkSounds": "true"})
                ).status_code == 422
                assert not received
                attempt["sparkSounds"] = True
                app.state.spark.phonemes = False
                assert "sparkSounds" not in (await c.get("/api/settings")).json()
                assert (await c.post("/api/take", json=attempt)).status_code == 200
                app.state.spark.phonemes = True
            for peer, headers in [
                ("100.77.1.2", AUTH),
                ("127.0.0.1", {}),
                ("127.0.0.1", {**AUTH, "Tailscale-User-Login": "other@example.test"}),
            ]:
                async with client(app, peer, headers) as c:
                    assert "sparkSounds" not in (await c.get("/api/settings")).json()
                    assert (await c.post("/api/take", json=attempt)).status_code == 200
            assert not received
            async with client(app) as c:
                response = await c.post("/api/take", json=attempt)
                assert response.json()["pronunciation"]["status"] == "ready"
                assert received == [raw]

    asyncio.run(run())
