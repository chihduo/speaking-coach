"""Transient evidence for a possible phrase ending. No grades or saved takes."""

import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Literal

import numpy as np
from scipy.ndimage import median_filter

RATE = 16000
FRAME = 512
TAIL_FRAMES = 6
FRAME_MS = FRAME * 1000 // RATE
REQUIRED_MS = TAIL_FRAMES * FRAME_MS
TOLERANCE_MS = 60


@dataclass(frozen=True)
class Pause:
    speech: bool
    quiet_ms: int  # Consecutive quiet frames at the end, capped at the test window.

    @property
    def quiet(self):
        return self.quiet_ms >= REQUIRED_MS


@dataclass(frozen=True)
class SoundTiming:
    status: Literal["confirmed", "unaligned", "untimed", "late"]
    gap_ms: int | None = None

    @property
    def confirmed(self):
        return self.status == "confirmed"


def speech_state(samples: np.ndarray) -> Pause:
    """Confirm speech and a quiet tail on an independent 16 kHz snapshot."""
    from faster_whisper.vad import get_vad_model

    if len(samples) < TAIL_FRAMES * FRAME:
        return Pause(False, 0)
    # Silero's batched wrapper uses a 512-sample frame and fresh state each call.
    probabilities = get_vad_model()(np.pad(samples, (0, -len(samples) % FRAME)))
    speech = int(np.count_nonzero(probabilities >= 0.5)) >= 6
    quiet_ms = 0
    for probability in reversed(probabilities[-TAIL_FRAMES:]):
        if not probability < 0.30:
            break
        quiet_ms += FRAME_MS
    return Pause(speech, quiet_ms)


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


def sound_timing(scorer, samples, text) -> SoundTiming:
    """Test timing only. The completed take supplies pronunciation feedback."""
    words = scorer.score((samples, RATE), text).words
    if not words or words[-1].omitted:
        return SoundTiming("unaligned")
    phones = words[-1].phones
    if not phones or phones[-1].end is None or not np.isfinite(phones[-1].end):
        return SoundTiming("untimed")
    audible = last_sound(samples)
    end = float(phones[-1].end)
    if end <= audible + TOLERANCE_MS / 1000:
        return SoundTiming("confirmed")
    if not audible:
        return SoundTiming("untimed")
    return SoundTiming("late", round((end - audible) * 1000))
