"""Transient evidence for a possible phrase ending. No grades or saved takes."""

import re
from difflib import SequenceMatcher

import numpy as np
from scipy.ndimage import median_filter

RATE = 16000


def speech_state(samples: np.ndarray) -> tuple[bool, bool]:
    """Confirm speech and a quiet tail on an independent 16 kHz snapshot."""
    from faster_whisper.vad import get_vad_model

    if len(samples) < 6 * 512:
        return False, False
    # Silero's batched wrapper uses a 512-sample frame and fresh state each call.
    probabilities = get_vad_model()(np.pad(samples, (0, -len(samples) % 512)))
    speech = int(np.count_nonzero(probabilities >= 0.5)) >= 6
    quiet = bool(np.all(probabilities[-6:] < 0.30))
    return speech, quiet


def tokens(text):
    return re.findall(r"[a-z0-9]+", text.lower().replace("’", "").replace("'", ""))


def matches(reference, heard):
    expected, actual = tokens(reference), tokens(heard)
    if not expected or not actual:
        return False
    blocks = SequenceMatcher(
        None, expected, actual, autojunk=False
    ).get_matching_blocks()
    coverage = sum(block.size for block in blocks) / len(expected)
    return actual[-2:] == expected[-2:] and coverage >= 0.8


def last_sound(samples):
    """Estimate the end of audible material in 10 ms frames."""
    frames = samples[: len(samples) // 160 * 160].reshape(-1, 160)
    rms = np.sqrt(np.mean(frames**2, axis=1))
    threshold = max(0.002, np.percentile(rms, 98) * 0.045, 2.5 * np.median(rms[-16:]))
    active = np.flatnonzero(median_filter(rms, size=5) > threshold)
    return (int(active[-1]) + 1) / 100 if len(active) else 0


def supported(scorer, samples, text):
    words = scorer.score((samples, RATE), text).words
    if not words:
        return False
    word = words[-1]
    if word.omitted or not word.phones or word.phones[-1].end is None:
        return False
    return word.phones[-1].end <= last_sound(samples) + 0.06
