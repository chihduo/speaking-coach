"""Exercise word selection without downloading a model or storing a recording."""

from threading import Lock
from types import SimpleNamespace

import pytest

from coach.pronunciation import FOCUS_BELOW, Pronunciada, review


def word(text, grade, prob=0.5, *, omitted=False):
    return SimpleNamespace(
        text=text,
        score=grade,
        prob=prob,
        omitted=omitted,
        phones=[
            SimpleNamespace(ipa="ɪ", score=0.93, start=0.1, end=0.2),
            SimpleNamespace(ipa="θ", score=0.27, start=0.2, end=0.3),
        ],
        syllables=[],
    )


def inputs(*words):
    def contrast(wi, pi):
        return {"expected": words[wi].phones[pi].ipa, "against": "s", "prob": 0.95}

    return (
        SimpleNamespace(words=words, warnings=[], audio={}, contrast=contrast),
        SimpleNamespace(
            duration=len(words),
            fits=True,
            words=[
                SimpleNamespace(
                    text=w.text, clip_start=float(i), clip_end=i + 0.7, found=True
                )
                for i, w in enumerate(words)
            ],
        ),
    )


def test_rank_by_unrounded_word_grade_even_when_probabilities_disagree():
    result, times = inputs(
        word("think", 0.581, prob=0.01),
        word("then", 0.95),
        word("think", 0.578, prob=0.7),
        word("again", 0.93),
    )
    feedback = review(result, times)
    assert feedback.status == "ready"
    assert feedback.focus == 2
    target = feedback.words[2]
    assert target.grade == pytest.approx(5.78)
    assert target.start == 2 and target.end == 2.7
    assert target.sound == "θ" and "tongue" in target.tip


def test_high_grades_allow_voluntary_practice_without_a_flag():
    feedback = review(*inputs(word("think", FOCUS_BELOW), word("again", 1)))
    assert feedback.focus is None
    assert feedback.words[1].grade == 10


def test_skip_unknown_omitted_and_untimed_words_without_shifting_indices():
    result, times = inputs(
        word("Xyzzy", 0.05),
        word("did", 0.1, omitted=True),
        word("not", 0.1),
        word("think", 0.55),
        word("about", 0.97),
        word("it", 0.9),
    )
    result.warnings = ["oov:xyzzy"]
    times.words[2].found = False
    feedback = review(result, times)
    assert feedback.words[:3] == [None, None, None]
    assert feedback.focus == 3


def test_retry_flag_short_circuits_word_alignment():
    result, _ = inputs(word("think", 0.44))
    result.audio = {"retry_recommended": True}
    provider = Pronunciada.__new__(Pronunciada)
    provider.lock = Lock()
    provider.scorer = SimpleNamespace(score=lambda audio, text: result)
    assert provider.assess([], 16000, "think").status == "uncertain"


@pytest.mark.parametrize(
    "condition", ["text", "mismatch", "length", "missing", "broad", "bounds"]
)
def test_unreliable_alignment_suppresses_word_advice(condition):
    result, times = inputs(word("think", 0.54), word("it", 0.74), word("through", 0.93))
    if condition == "text":
        times.words[1].text = "something"
    if condition == "mismatch":
        times.fits = False
    if condition == "length":
        times.words.pop()
    if condition == "missing":
        result.words[0].omitted = result.words[1].omitted = True
    if condition == "broad":
        result.words[2].score = 0.18
    if condition == "bounds":
        times.words[0].clip_start = -1
        times.words[1].clip_end = 999
    feedback = review(result, times)
    assert feedback.status == "uncertain"
    assert feedback.words is None and feedback.focus is None


def test_estimated_sounds_are_positional_and_separate_from_grades():
    result, times = inputs(word("with", 0.93), word("with", 0.84))

    def contrast(wi, pi):
        return {
            "expected": result.words[wi].phones[pi].ipa,
            "against": "i" if pi == 0 else "s",
            "prob": 0.05 if (wi, pi) == (1, 0) else 0.98,
        }

    result.contrast = contrast
    review_data = review(result, times)
    first, second = review_data.words
    assert review_data.focus is None
    assert [p.detected for p in first.sounds] == ["ɪ", "θ"]
    assert [p.detected for p in second.sounds] == ["i", "θ"]
    assert second.practice == 0 and second.sound == "ɪ"
    assert "sheep and ship" in second.tip
    assert second.grade == pytest.approx(8.4)


@pytest.mark.parametrize(
    "prob,detected",
    [
        (None, None),
        (float("nan"), None),
        (-0.01, None),
        (0.1, "s"),
        (0.35, None),
        (0.79, None),
        (0.9, "θ"),
        (1.1, None),
    ],
)
def test_conditional_estimate_never_automatically_uses_the_competitor(prob, detected):
    result, times = inputs(word("with", 0.8))
    result.contrast = lambda wi, pi: {"expected": "θ", "against": "s", "prob": prob}
    sounds = review(result, times).words[0].sounds
    # First position belongs to another target, even a decisive value must be ignored.
    assert sounds[0].expected == "ɪ" and sounds[0].detected is None
    assert sounds[1].expected == "θ" and sounds[1].detected == detected


def test_uncertain_contrast_does_not_penalize_a_high_word_grade():
    result, times = inputs(word("pronunciation", 0.9911))
    result.words[0].phones[0].ipa = "oʊ"
    result.contrast = lambda wi, pi: {
        "expected": result.words[wi].phones[pi].ipa,
        "against": "ʊ",
        "prob": 0.8539 if pi == 0 else 0.95,
    }
    feedback = review(result, times)
    assert feedback.words[0].sounds[0].detected is None
    assert feedback.words[0].grade == pytest.approx(9.911)
    assert feedback.focus is None


def test_missing_evidence_preserves_word_tip_and_does_not_invent_a_sound():
    result, times = inputs(word("with", 0.56))
    result.words[0].phones[0].end = 0.1

    def unavailable(wi, pi):
        assert pi == 1
        raise ValueError("No acoustic evidence")

    result.contrast = unavailable
    target = review(result, times).words[0]
    assert target.grade == pytest.approx(5.6)
    assert [s.detected for s in target.sounds] == [None, None]
    assert "tongue" in target.tip


@pytest.mark.parametrize(
    "prob,match", [(0.01, False), (0.5, None), (0.99, True), (None, None)]
)
def test_word_stress_is_an_estimate_for_the_expected_syllable(prob, match):
    result, times = inputs(word("ago", 0.95))
    unit = result.words[0]
    unit.phones[0].ipa = "ə"
    unit.phones[1].ipa = "g"
    unit.phones.append(SimpleNamespace(ipa="oʊ", score=0.99, start=0.3, end=0.6))
    unit.syllables = [
        SimpleNamespace(stress_expected=0),
        SimpleNamespace(stress_expected=1, stress_prob=prob, start=0.2, end=0.6),
    ]
    reviewed = review(result, times).words[0]
    assert reviewed.stress.ipa == "ɡoʊ"
    assert (reviewed.stress.syllable, reviewed.stress.total) == (2, 2)
    assert reviewed.stress.match is match
    assert reviewed.sounds[1].detected == "ɡ"


def test_sentence_grades_use_the_model_scales_and_real_omissions():
    result, times = inputs(
        word("we", 0.76), word("should", 0.2, omitted=True), word("go", 0.91)
    )
    result.prob = 0.99
    result.scores = {"accuracy": 0.79, "fluency": 0.91, "prosodic": 0.81, "total": 0.83}
    result.completeness = 2 / 3
    # Playback padding and the aligned endpoints have different purposes.
    times.words[0].start, times.words[0].end = 0.045, 0.655
    feedback = review(result, times)
    assert feedback.scores == pytest.approx(
        {
            "accuracy": 7.9,
            "fluency": 9.1,
            "prosody": 8.1,
            "overall": 8.3,
            "completeness": 200 / 3,
        }
    )
    assert feedback.omitted == ["should"]
    assert feedback.words[0].bounds == (0.045, 0.655)
    assert (feedback.words[0].start, feedback.words[0].end) == (0, 0.7)
    assert feedback.words[1] is None
    times.fits = False
    uncertain = review(result, times)
    assert uncertain.scores is None and uncertain.omitted is None


def test_missing_or_invalid_evidence_does_not_make_a_zero_or_an_omission():
    result, times = inputs(
        word("we", 0.88),
        word("take", 0.84),
        word("our", 0.5),
        word("Xyzzy", 0.22, omitted=True),
    )
    result.warnings = ["oov:xyzzy"]
    times.words[2].found = False
    times.words[0].start, times.words[0].end = -1, 0.5
    result.scores = {"accuracy": float("nan"), "total": 0, "prosodic": 1.2}
    result.completeness = None
    feedback = review(result, times)
    assert feedback.scores == {"overall": 0}
    assert feedback.omitted == []
    assert feedback.words[0].bounds is None
