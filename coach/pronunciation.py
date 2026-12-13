"""Scripted US English word feedback. Times refer to the original, untrimmed clips."""

import math
import os
from dataclasses import dataclass
from threading import Lock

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


@dataclass(frozen=True)
class Span:
    text: str
    start: float
    end: float


@dataclass(frozen=True)
class Word(Span):
    grade: float
    sound: str | None
    tip: str


@dataclass(frozen=True)
class Review:
    status: str
    words: list[Word | None] | None = None
    focus: int | None = None


def span_for(timing, duration):
    start, end = timing.clip_start, timing.clip_end
    if (
        not timing.found
        or start is None
        or end is None
        or not 0 <= start < end <= duration + 0.001
    ):
        return None
    return Span(timing.text, start, min(duration, end))


def sound_cue(phones):
    ranked = [p for p in phones if p.score is not None and math.isfinite(p.score)]
    if ranked:
        target = min(ranked, key=lambda p: p.score).ipa
        sound = IPA.get(target, target)
        if sound in SOUNDS:
            return sound, SOUNDS[sound]
    return (
        None,
        "Listen for the beginning and ending. Say the word slowly, then repeat the sentence.",
    )


def review(result, timings):
    if not timings.fits:
        return Review("uncertain")
    if len(result.words) != len(timings.words):
        return Review("uncertain")
    guesses = {w[4:].casefold() for w in result.warnings if w.startswith("oov:")}
    words = []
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
            words.append(None)
            continue
        sound, tip = sound_cue(w.phones)
        words.append(
            Word(w.text, span.start, span.end, float(w.score) * 10, sound, tip)
        )

    usable = [i for i, w in enumerate(words) if w is not None]
    # Forced alignment sometimes assigns many low scores to an unrelated sentence.
    if (
        not usable
        or len(usable) * 2 < len(words)
        or (
            len(usable) >= 3
            and sum(words[i].grade < 6 for i in usable) * 2 > len(usable)
        )
    ):
        return Review("uncertain")
    best = min(usable, key=lambda i: words[i].grade)
    focus = best if words[best].grade < FOCUS_BELOW * 10 else None
    return Review("ready", words, focus)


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

    def assess(self, samples, rate, text):
        with self.lock:
            audio = (samples, rate)
            result = self.scorer.score(audio, text)
            if (result.audio or {}).get("retry_recommended"):
                return Review("uncertain")
            times = self.scorer.timings(audio, text, short_word=0, padding=0.045)
        return review(result, times)
