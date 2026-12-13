import numpy as np
import pytest

from coach.analysis import BadTake, LocalCoach, Praat, Summary, choose_cue

rate = 16000


def tone(base=130, movement=0, length=2):
    t = np.arange(int(rate * length)) / rate
    f = base * np.exp2(movement * np.clip((t - length + 0.36) / 0.32, 0, 1) / 12)
    return 0.35 * np.sin(2 * np.pi * np.cumsum(f) / rate)


def measurements(sound):
    return Praat().analyze(sound, rate).summary


def test_octave_transposition_and_silence_are_not_errors():
    reference = measurements(tone(movement=6))
    shifted = measurements(np.pad(tone(260, 6), (rate, 3 * rate)))
    assert reference.duration == pytest.approx(shifted.duration, abs=0.03)
    assert reference.ending > 2.5
    assert abs(reference.ending - shifted.ending) < 0.4
    assert choose_cue(reference, shifted).focus == "match"


def test_pitch_direction_and_retry():
    ref = measurements(tone(160, 6))
    first = measurements(tone(225, -6))
    second = measurements(tone(225, 6))
    assert first.ending < -2.5
    assert choose_cue(ref, first).title == "Lift the ending"
    assert choose_cue(first, ref).title == "Lower the ending"
    assert LocalCoach().explain(ref, second, first).progress


def test_real_seconds_and_pauses():
    ref = measurements(tone())
    assert choose_cue(ref, measurements(tone(length=2.5))).title == "Pick up the pace"
    assert choose_cue(ref, measurements(tone(length=1.5))).title == "Give the words more time"
    paused = measurements(np.r_[tone(length=1), np.zeros(9600), tone(length=1)])
    assert paused.pause == pytest.approx(0.6, abs=0.03)
    assert choose_cue(ref, paused).focus == "pause"


def test_cue_does_not_guess_unvoiced_ending():
    ref = Summary(duration=2, pause=0, spread=4, ending=4)
    clue = choose_cue(ref, ref.model_copy(update={"ending": None}))
    assert clue.focus != "ending"
    assert "too short" in clue.text


@pytest.mark.parametrize(
    "sound",
    [
        np.zeros(rate),
        tone(length=0.15),
        tone() * 4,
        np.random.default_rng(40).normal(0, 0.1, rate * 2),
    ],
)
def test_unusable_audio(sound):
    with pytest.raises(BadTake):
        measurements(sound)
