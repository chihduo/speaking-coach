"""Scripted US English word feedback. Times refer to the original, untrimmed clips."""

import math
import os
from dataclasses import dataclass, field
from threading import Lock

from . import phonemes
from .ending import sound_timing
from .models import WORD_MODEL, WORD_SHA256, verified

# Near the conservative 200-suggestion cutoff in the local SpeechOcean study.
# The estimate chooses a practice opportunity. It is not a pass/fail rule.
FOCUS_BELOW = 0.68

# Each cue describes a target sound. Do not guess what the learner said instead.
SOUNDS = {
    "θ": "as in think. Rest your tongue tip lightly between your front teeth and blow gently without voicing.",
    "ð": "as in this. Let air flow past your tongue tip between your front teeth and add a gentle buzz.",
    "ɹ": "as in right. Draw your tongue tip back slightly without touching the roof of your mouth.",
    "l": "as in light. Touch the ridge behind your upper teeth and let air move past the sides of your tongue.",
    "ɫ": "as in feel. Raise the back of your tongue and touch the ridge behind your top teeth with the tip.",
    "f": "as in fine. Touch your lower lip to your upper teeth and let air flow without a buzz.",
    "v": "as in vine. Touch your lower lip to your upper teeth and keep your voice buzzing as air flows.",
    "w": "as in west. Round your lips, then glide into the vowel without touching your teeth.",
    "s": "as in see. Keep your tongue just behind your teeth and let a thin stream of air hiss out.",
    "z": "as in zoo. Make a narrow stream of air behind your teeth and add a steady buzz.",
    "ʃ": "as in shoe. Round your lips slightly and let air pass over the front of your tongue.",
    "ʒ": "as in vision. Make the sound in the middle of the word with rounded lips and a gentle buzz.",
    "tʃ": "as in chair. Start with your tongue just behind your upper teeth and release into a short sh sound.",
    "dʒ": "as in job. Start with your tongue just behind your upper teeth and release with a buzz.",
    "p": "as in pen. Close both lips briefly, then release the air without voicing.",
    "b": "as in book. Close both lips briefly and release with your voice on.",
    "t": "as in tea. Touch the ridge behind your upper teeth with your tongue tip and release cleanly.",
    "d": "as in day. Touch the ridge behind your upper teeth and release with your voice on.",
    "k": "as in key. Raise the back of your tongue to stop the air, then release it.",
    "ɡ": "as in go. Close the back of your tongue against the soft palate and release with your voice on.",
    "h": "as in home. Shape your mouth for the next vowel and breathe out gently into it.",
    "m": "as in moon. Bring your lips together and let the sound hum through your nose.",
    "n": "as in noon. Touch the ridge behind your top teeth with your tongue and let the sound flow through your nose.",
    "ŋ": "as in sing. Raise the back of your tongue and let the sound hum through your nose.",
    "j": "as in yes. Lift the middle of your tongue toward the roof of your mouth, then glide into the vowel.",
    "ɪ": "as in ship. Relax your lips and lower your tongue slightly from the vowel in sheep.",
    "i": "as in sheep. Keep the front of your tongue high and your lips slightly spread.",
    "ɛ": "as in bed. Keep your tongue toward the front and let your jaw open a little.",
    "æ": "as in cat. Open your jaw a little wider than for bed and keep your tongue forward.",
    "ɑ": "as in father. Open your jaw and keep your tongue low and slightly back.",
    "ɔ": "as in law. Open your jaw and round your lips slightly.",
    "ə": "as in the first syllable of about. Relax your jaw and keep the vowel light and short.",
    "ʌ": "as in cup. Keep your lips relaxed and your tongue near the center of your mouth.",
    "ʊ": "as in book. Round your lips loosely and relax your tongue.",
    "u": "as in food. Round your lips and lift your tongue toward the roof of your mouth.",
    "eɪ": "as in day. Start with your jaw slightly open, then glide toward the vowel in see.",
    "aɪ": "as in my. Start with an open jaw and glide toward the vowel in sit.",
    "oʊ": "as in go. Round your lips a little more as the vowel finishes.",
    "aʊ": "as in now. Start open, then round your lips and lift your tongue.",
    "ɔɪ": "as in boy. Start with rounded lips, then glide toward the vowel in sit.",
    "ɝ": "as in bird. Pull your tongue back slightly and hold the vowel with your tongue off the roof of your mouth.",
    "ɚ": "as in the last syllable of teacher. Keep it short and draw your tongue back slightly.",
}
IPA = {"l̴": "ɫ", "g": "ɡ", "ɜ˞": "ɝ", "ə˞": "ɚ"}

# Target first, then the possible alternative. These drills teach a contrast
# without claiming that the learner definitely produced a particular word.
PAIR_TIPS = {
    ("θ", "s"): (
        "as in think. "
        "Move your tongue tip forward until it just shows between your teeth. Keep the air soft. Alternate sink and think."
    ),
    ("θ", "t"): (
        "as in three. "
        "Keep air flowing gently between your tongue and teeth. Alternate tree and three."
    ),
    ("ð", "d"): (
        "as in they. "
        "Let air flow past your tongue tip between your teeth while your voice buzzes. Alternate day and they."
    ),
    ("ɹ", "l"): (
        "as in right. "
        "Pull your tongue tip slightly back so it stays off the ridge behind your teeth. Alternate light and right."
    ),
    ("l", "ɹ"): (
        "as in light. "
        "Touch the ridge behind your front teeth with your tongue tip. Alternate right and light."
    ),
    ("ɪ", "i"): (
        "as in ship. "
        "Relax your lips and lower the front of your tongue a little. Alternate sheep and ship."
    ),
    ("i", "ɪ"): (
        "as in sheep. "
        "Lift the front of your tongue and spread your lips slightly. Alternate ship and sheep."
    ),
    ("v", "w"): (
        "as in vest. "
        "Touch your lower lip to your top teeth and add a gentle buzz. Alternate west and vest."
    ),
    ("w", "v"): (
        "as in west. "
        "Keep your teeth off your lower lip. Round both lips and glide into the vowel. Alternate vest and west."
    ),
    ("v", "f"): (
        "as in van. "
        "Keep your lip against your teeth and add voice. Feel your throat vibrate as you alternate fan and van."
    ),
    ("f", "v"): (
        "as in fan. "
        "Keep air flowing between your top teeth and lower lip without a buzz. Alternate van and fan."
    ),
    ("z", "s"): (
        "as in rise. Let the final sound buzz gently. Alternate rice and rise."
    ),
    ("s", "z"): (
        "as in rice. "
        "Let a steady stream of air hiss out without a buzz. Alternate rise and rice."
    ),
}


@dataclass(frozen=True)
class Span:
    text: str
    start: float
    end: float
    # Playback includes a small margin. Rhythm uses the aligned word itself.
    bounds: tuple[float, float] | None = field(default=None, kw_only=True)


@dataclass(frozen=True)
class Sound:
    expected: str
    detected: str | None
    tip: str
    probable: str | None = None


@dataclass(frozen=True)
class Stress:
    syllable: int  # one-based for display
    total: int
    ipa: str
    match: bool | None


@dataclass(frozen=True)
class Word(Span):
    grade: float
    sound: str | None
    tip: str
    sounds: list[Sound]
    practice: int | None
    stress: Stress | None


@dataclass(frozen=True)
class Review:
    status: str
    words: list[Word | None] | None = None
    focus: int | None = None
    scores: dict[str, float] | None = None
    omitted: list[str] | None = None
    issues: list[str] | None = None
    sound_check: str | None = None


def sentence_scores(result):
    # These are regressions on expert grades. The pass probability is separate.
    source = getattr(result, "scores", None) or {}
    values = {
        "accuracy": source.get("accuracy"),
        "fluency": source.get("fluency"),
        "prosody": source.get("prosodic"),
        "overall": source.get("total"),
        "completeness": getattr(result, "completeness", None),
    }
    return {
        key: float(value) * (100 if key == "completeness" else 10)
        for key, value in values.items()
        if value is not None and 0 <= value <= 1
    }


def span_for(timing, duration):
    start, end = timing.clip_start, timing.clip_end
    if (
        not timing.found
        or start is None
        or end is None
        or not 0 <= start < end <= duration + 0.001
    ):
        return None
    bounds = None
    if (
        getattr(timing, "start", None) is not None
        and getattr(timing, "end", None) is not None
        and 0 <= timing.start < timing.end <= duration + 0.001
    ):
        bounds = (timing.start, min(duration, timing.end))
    return Span(timing.text, start, min(duration, end), bounds=bounds)


LISTEN = "Listen for the beginning and ending. Say the word slowly, then repeat the sentence."
# A two-way contrast is conditional on the two candidates. Leave the middle
# range undecided and never present the runner-up as a transcription.
CONTRAST_LIMIT = 0.10


def ipa(symbol):
    return IPA.get(symbol, symbol)


def aligned(phone):
    return phonemes.center(phone.start, phone.end) is not None


def sound_pair(result, wi, pi, phone):
    if not aligned(phone):
        return None
    try:
        pair = result.contrast(wi, pi)
    except (ValueError, IndexError, ArithmeticError, RuntimeError):
        # A result can lack the acoustic evidence needed for contrast.
        return None
    if not pair:
        return None
    prob, other = pair.get("prob"), pair.get("against")
    if (
        pair.get("expected") != phone.ipa
        or not other
        or other == phone.ipa
        or prob is None
        or not 0 <= prob <= 1
    ):
        return None
    return prob, other


def word_stress(word):
    syllables = word.syllables
    primary = [i for i, s in enumerate(syllables) if s.stress_expected == 1]
    if len(syllables) < 2 or len(primary) != 1:
        return None
    index = primary[0]
    target = syllables[index]
    # English syllable text is often empty. Its time span groups the target phones.
    group = ""
    # Skip the IPA fragment if we might only have part of a syllable.
    if aligned(target) and all(aligned(p) for p in word.phones):
        group = "".join(
            ipa(p.ipa)
            for p in word.phones
            if target.start <= p.start and p.end <= target.end
        )
    prob = target.stress_prob if aligned(target) else None
    match = None
    if prob is not None and 0 <= prob <= 1:
        if prob >= 0.8:
            match = True
        elif prob <= 0.2:
            match = False
    return Stress(index + 1, len(syllables), group, match)


def resolve_sounds(result, usable, check):
    """Keep confirmed estimates separate from display-only probable matches."""
    positions = []
    for wi in usable:
        for pi, phone in enumerate(result.words[wi].phones):
            pair = sound_pair(result, wi, pi, phone)
            prob, other = pair or (None, None)
            detected = None
            if prob is not None:
                if prob >= 1 - CONTRAST_LIMIT:
                    detected = ipa(phone.ipa)
                elif prob <= CONTRAST_LIMIT:
                    detected = ipa(other)
            rule = phonemes.candidate(prob, phone.score) if not detected else None
            positions.append((wi, phone, detected, rule))

    status = None
    peaks = []
    if check and any(rule == "check" for _, _, _, rule in positions):
        try:
            peaks = check()
        except Exception:  # noqa: BLE001 - keep the local result on provider failure
            peaks = None
        status = "checked" if peaks is not None else "unavailable"
    centers = [phonemes.center(ph.start, ph.end) for _, ph, _, _ in positions]
    words = {wi: [] for wi in usable}
    for (wi, phone, detected, rule), peak in zip(
        positions, phonemes.matches(centers, peaks or []), strict=True
    ):
        expected = ipa(phone.ipa)
        probable = "local" if rule == "local" else None
        if rule == "check" and phonemes.corroborates(expected, peak):
            probable = "spark"
        tip = PAIR_TIPS.get((expected, detected), SOUNDS.get(expected, LISTEN))
        words[wi].append(Sound(expected, detected, tip, probable))
    return words, status


def word_feedback(word, span, sounds):
    # A concrete contrast is a more useful place to start than a generic cue.
    # This choice only affects the selected *sound*, never the grade or word ranking.
    differences = [
        i
        for i, sound in enumerate(sounds)
        if sound.detected and sound.detected != sound.expected
    ]

    def grade(index):
        value = word.phones[index].score
        return value if value is not None and math.isfinite(value) else math.inf

    practice = min(differences or range(len(sounds)), key=grade, default=None)
    chosen = sounds[practice] if practice is not None else None
    return Word(
        span.text,
        span.start,
        span.end,
        float(word.score) * 10,
        chosen.expected if chosen and chosen.expected in SOUNDS else None,
        chosen.tip if chosen else LISTEN,
        sounds,
        practice,
        word_stress(word),
        bounds=span.bounds,
    )


def review(result, timings, check=None):
    if not timings.fits:
        return Review("uncertain")
    if len(result.words) != len(timings.words):
        return Review("uncertain")
    guesses = {w[4:].casefold() for w in result.warnings if w.startswith("oov:")}
    spans = []
    for w, timing in zip(result.words, timings.words):
        if w.text != timing.text:
            return Review("uncertain")
        span = span_for(timing, timings.duration)
        # Keep missing positions in the list so repeated words retain their identity.
        if (
            not span
            or w.omitted
            or w.text.casefold() in guesses
            or w.score is None
            or not 0 <= w.score <= 1
        ):
            span = None
        spans.append(span)

    usable = [i for i, span in enumerate(spans) if span is not None]
    # Forced alignment sometimes assigns many low scores to an unrelated sentence.
    if (
        not usable
        or len(usable) * 2 < len(spans)
        or (
            len(usable) >= 3
            and sum(result.words[i].score < 0.6 for i in usable) * 2 > len(usable)
        )
    ):
        return Review("uncertain")
    best = min(usable, key=lambda i: result.words[i].score)
    focus = best if result.words[best].score < FOCUS_BELOW else None
    estimates, status = resolve_sounds(result, usable, check)
    words = [
        word_feedback(result.words[i], span, estimates[i]) if span else None
        for i, span in enumerate(spans)
    ]
    # Unknown words and missing alignments alone do not imply an omission.
    omitted = [
        w.text for w in result.words if w.omitted and w.text.casefold() not in guesses
    ]
    return Review(
        "ready", words, focus, sentence_scores(result), omitted, sound_check=status
    )


class Pronunciada:
    locales = ("en-US",)

    def __init__(self):
        # An explicit, verified local backbone bypasses the library's download path.
        if not verified(WORD_MODEL, WORD_SHA256):
            raise RuntimeError(
                "Run python -m coach.models before enabling word feedback."
            )
        from pronunciada import Scorer

        os.environ["PRONUNCIADA_BACKBONE"] = str(WORD_MODEL)
        self.scorer = Scorer("en", precision="q4", threads=4, cache_size=0)
        self.lock = Lock()

    def align(self, samples, rate, text):
        with self.lock:
            times = self.scorer.timings(
                (samples, rate), text, check=False, short_word=0, padding=0.045
            )
        return [span_for(w, times.duration) for w in times.words]

    def check_ending(self, samples, text):
        with self.lock:
            return sound_timing(self.scorer, samples, text)

    def assess(self, samples, rate, text, *, check=None):
        with self.lock:
            audio = (samples, rate)
            result = self.scorer.score(audio, text)
            quality = result.audio or {}
            if quality.get("retry_recommended"):
                return Review("uncertain", issues=quality.get("issues"))
            times = self.scorer.timings(audio, text, short_word=0, padding=0.045)
        return review(result, times, check)
