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
            SimpleNamespace(ipa="ɪ", score=0.93),
            SimpleNamespace(ipa="θ", score=0.27),
        ],
    )


def inputs(*words):
    return (
        SimpleNamespace(words=words, warnings=[], audio={}),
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
