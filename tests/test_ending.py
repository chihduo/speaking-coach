import asyncio
import base64
from types import SimpleNamespace
from unittest.mock import Mock

import httpx
import numpy as np
import pytest

from coach import ending
from coach.analysis import LocalCoach, Praat
from coach.providers import Providers
from coach.server import create_app
from tests.test_api import ToneVoice


@pytest.mark.parametrize(
    "reference, heard, expected",
    [
        ("Let’s go home.", "LET'S go, home!", True),
        ("Let’s go home.", "Let's go", False),
        ("We can leave right now.", "We leave right now", True),
        ("We can leave right now.", "We leave now", False),
        ("We can leave right now.", "We can leave later now", False),
        ("Very, very good.", "Very good", False),
        ("Sure!", "Sure.", True),
        ("Sure!", "", False),
        ("...", "...", False),
    ],
)
def test_match_requires_coverage_and_ending(reference, heard, expected):
    assert ending.matches(reference, heard) is expected


@pytest.mark.parametrize(
    "written, spoken",
    [
        ("Wait 1 minute.", "Wait one minute."),
        ("2", "Two!"),
        ("Practice 15 minutes.", "Practice fifteen minutes."),
        ("Use 21 days.", "Use twenty-one days."),
        ("Chapter 42.", "Chapter forty two."),
        ("0 mistakes", "zero mistakes"),
        ("105", "one hundred and five"),
        ("100 days", "a hundred days"),
        ("Spend 1.5 hours.", "Spend one point five hours."),
        ("1.05", "one point zero five"),
        ("2 million", "two million"),
        ("1,234", "one thousand two hundred thirty-four"),
        ("Count 1, 2, 3.", "Count one, two, three."),
        ("Stay for 2 hours, then 2 minutes.", "Stay for two hours, then two minutes."),
    ],
)
def test_equivalent_numbers_match_in_both_directions(written, spoken):
    assert ending.compare(written, spoken) == ending.Comparison(True, [])
    assert ending.compare(spoken, written) == ending.Comparison(True, [])


@pytest.mark.parametrize(
    "reference, heard, marked",
    [
        (
            "Study for one hour or two hours, or life gets in the way.",
            "Study for 1 hour or 2 hours, or life  gets in a way.",
            ["a"],
        ),
        ("Let's try that again.", "LET’S try, that again!", []),
        ("Don't leave.", "Don't just leave!", ["just"]),
        ("We are here.", "We’re here.", ["We’re"]),
        ("Very, very good.", "Very good.", []),
        ("Try it again.", "Try it it again.", ["it"]),
        ("Take a step and take a breath.", "Take a step, take the breath.", ["the"]),
        ("Okay.", "", []),
        ("Choose twenty-one.", "Choose 22.", ["22"]),
        ("Choose 22.", "Choose twenty-one.", ["twenty-one"]),
        ("Read chapter one.", "📖 Read chapter 2.", ["2"]),
        ("Take two.", "Take too.", ["too"]),
        ("Wait for me.", "Wait 4 me.", ["4"]),
        ("One room.", "01 room.", ["01"]),
        ("B2", "B two", ["B", "two"]),
        ("1.5", "1.05", ["1.05"]),
        ("one five", "1.5", ["1.5"]),
    ],
)
def test_heard_highlights_use_the_same_alignment(reference, heard, marked):
    comparison = ending.compare(reference, heard)
    assert [heard[a:b] for a, b in comparison.mismatches] == marked


def test_distinct_numbers_do_not_bypass_the_ending_or_coverage_checks():
    assert not ending.matches(
        "Read this page for twenty-one minutes.", "Read this page for 31 minutes."
    )
    assert not ending.matches("Count to twelve.", "Count to one two.")
    assert not ending.matches(
        "Study for one hour or two hours, or life gets in the way.",
        "Study for 1 hour or 2 hours, or life gets in a way.",
    )
    assert ending.matches(
        "Study for one hour or two hours, or life gets in the way.",
        "Study for 1 hour or 2 hours, or life gets in the way.",
    )
    assert not ending.matches("I plan to read for two hours.", "2 hours.")


def test_pause_measures_only_consecutive_quiet_frames_at_the_end(monkeypatch):
    from faster_whisper import vad

    probabilities = np.array([0.9] * 6 + [0.1, 0.3, 0.2, 0.1, 0.1, 0.1])
    monkeypatch.setattr(vad, "get_vad_model", lambda: lambda _: probabilities)
    samples = np.zeros(len(probabilities) * 512, dtype=np.float32)
    pause = ending.speech_state(samples)
    assert pause.speech and not pause.quiet and pause.quiet_ms == 128
    probabilities[7] = 0.29
    pause = ending.speech_state(samples)
    assert pause.quiet and pause.quiet_ms == 192
    probabilities[-1] = 0.8
    assert ending.speech_state(samples).quiet_ms == 0
    assert not ending.speech_state(samples[:512]).speech


def test_final_sound_must_be_supported_by_audio():
    samples = np.zeros(ending.RATE, dtype=np.float32)
    samples[:8000] = 0.5
    phone = SimpleNamespace(end=0.54)
    word = SimpleNamespace(omitted=False, phones=[phone])
    scorer = Mock()
    scorer.score.return_value.words = [word]

    def check():
        return ending.sound_timing(scorer, samples, "Home.")

    assert check().confirmed
    phone.end = 0.56
    assert check().confirmed
    phone.end = 0.7  # The aligner placed this sound well into silence.
    assert check() == ending.SoundTiming("late", 200)
    phone.end = None
    assert check() == ending.SoundTiming("untimed")
    word.omitted = True
    phone.end = 0.5
    assert check() == ending.SoundTiming("unaligned")
    scorer.score.return_value.words = []
    assert not check().confirmed


def test_completion_only_checks_pauses_and_returns_flags(monkeypatch, caplog):
    async def check():
        services = Providers(ToneVoice(), Praat(), LocalCoach(), "test", 1.0)
        app = create_app(services)
        phrase = "Private phrase."
        part = {"text": phrase, "pcm": base64.b64encode(bytes(32000)).decode()}
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="http://127.0.0.1:8765",
            ) as client,
        ):
            url = "/api/completion"
            assert not (await client.get("/api/settings")).json()["smartStop"]
            assert (await client.post(url, json=part)).status_code == 503
            services.transcription = reader = Mock()
            services.pronunciation = scorer = Mock()
            assert (await client.get("/api/settings")).json()["smartStop"]
            for origin in ("null", "https://elsewhere.example"):
                blocked = await client.post(url, json=part, headers={"origin": origin})
                assert blocked.status_code == 403
            for invalid in ({"pcm": "bad!"}, {"text": " "}, {"text": "x" * 481}):
                result = await client.post(url, json=part | invalid)
                assert result.status_code == 422
                assert phrase not in result.text

            state = Mock(return_value=ending.Pause(False, 192))
            monkeypatch.setattr(ending, "speech_state", state)
            quiet = await client.post(url, json=part)
            assert quiet.json() == {"speech": False, "complete": False}
            state.return_value = ending.Pause(True, 64)
            ongoing = await client.post(url, json=part)
            assert ongoing.json() == {"speech": True, "complete": False}
            reader.recognize.assert_not_called()
            state.return_value = ending.Pause(True, 192)
            long_line = "another word " * 22 + "at the end."
            reader.recognize.return_value = long_line
            preview = await client.post(
                url, json=part | {"text": long_line, "feedback": "preview"}
            )
            assert preview.json()["matched"]
            reader.recognize.return_value = "Private"
            assert not (await client.post(url, json=part)).json()["complete"]
            scorer.check_ending.assert_not_called()
            reader.recognize.return_value = phrase
            for supported in (False, True):
                scorer.check_ending.return_value = (
                    ending.SoundTiming("confirmed")
                    if supported
                    else ending.SoundTiming("late", 140)
                )
                result = await client.post(url, json=part)
                assert result.json() == {"speech": True, "complete": supported}
                assert result.headers["cache-control"] == "no-store"
            scorer.assess.assert_not_called()
            # Live previews transcribe speech without a pause. Even if
            # Whisper guesses the full sentence, they cannot finish a take.
            scorer.check_ending.reset_mock()
            reader.recognize.reset_mock()
            preview = part | {"feedback": "preview"}
            final = part | {"feedback": "ending"}
            state.return_value = ending.Pause(False, 192)
            assert (await client.post(url, json=preview)).json()["heard"] == ""
            reader.recognize.assert_not_called()
            for quiet_tail in (False, True):
                state.return_value = ending.Pause(True, 192 if quiet_tail else 64)
                response = await client.post(url, json=preview)
                assert response.headers["cache-control"] == "no-store"
                assert response.json() == {
                    "speech": True,
                    "quiet": quiet_tail,
                    "heard": phrase,
                    "matched": True,
                    "complete": False,
                }
            scorer.check_ending.assert_not_called()
            state.return_value = ending.Pause(True, 64)
            pending = (await client.post(url, json=final)).json()
            assert pending["pause"] == {"quietMs": 64, "requiredMs": 192}
            assert pending["heard"] == "" and not pending["quiet"]
            assert "timing" not in pending and not pending["complete"]
            scorer.check_ending.assert_not_called()
            state.return_value = ending.Pause(True, 192)
            # Digits and number words share the comparison, but the transcript
            # and the reference passed to the final sound check stay unchanged.
            number = "Practice for fifteen minutes."
            reader.recognize.return_value = "Practice for 15 minutes."
            p = (await client.post(url, json=preview | {"text": number})).json()
            assert p["matched"] and not p["complete"] and "mismatches" not in p
            scorer.check_ending.assert_not_called()
            scorer.check_ending.return_value = ending.SoundTiming("confirmed")
            verdict = (await client.post(url, json=final | {"text": number})).json()
            assert verdict["complete"] and verdict["matched"]
            assert verdict["heard"] == "Practice for 15 minutes."
            assert verdict["mismatches"] == []
            assert scorer.check_ending.call_args.args[1] == number
            scorer.check_ending.reset_mock()
            reader.recognize.return_value = "Practice for 16 minutes."
            verdict = (await client.post(url, json=final | {"text": number})).json()
            assert not verdict["complete"] and not verdict["matched"]
            assert verdict["mismatches"] == [[13, 15]]
            scorer.check_ending.assert_not_called()
            reader.recognize.return_value = "Different words."
            mismatch = (await client.post(url, json=final)).json()
            assert mismatch["heard"] == "Different words."
            assert not mismatch["matched"] and not mismatch["complete"]
            scorer.check_ending.assert_not_called()
            reader.recognize.return_value = phrase
            for supported in (False, True):
                scorer.check_ending.return_value = (
                    ending.SoundTiming("confirmed")
                    if supported
                    else ending.SoundTiming("late", 140)
                )
                verdict = (await client.post(url, json=final)).json()
                assert verdict["matched"] and verdict["heard"] == phrase
                assert verdict["complete"] is supported
                assert verdict["pause"] == {"quietMs": 192, "requiredMs": 192}
                assert verdict["timing"]["status"] == (
                    "confirmed" if supported else "late"
                )
                assert verdict["timing"]["gapMs"] == (None if supported else 140)
                assert verdict["timing"]["toleranceMs"] == 60
            scorer.assess.assert_not_called()
            invalid = await client.post(url, json=part | {"feedback": "unknown"})
            assert invalid.status_code == 422
            assert phrase not in invalid.text
            reader.recognize.side_effect = RuntimeError(phrase)
            assert (await client.post(url, json=preview)).status_code == 503
            failure = await client.post(url, json=part)
            assert failure.status_code == 503
            assert phrase not in failure.text and phrase not in caplog.text

    asyncio.run(check())
