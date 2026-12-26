"""Prosody measurements. All times are seconds from the start of the audio."""

from dataclasses import dataclass
from math import gcd

import numpy as np
import parselmouth
from pydantic import BaseModel, ConfigDict, Field
from scipy.ndimage import median_filter
from scipy.signal import resample_poly


class BadTake(ValueError):
    """A recoverable recording issue the learner can fix."""


class Summary(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    duration: float = Field(gt=0, le=120)
    pause: float = Field(ge=0, le=120)
    spread: float = Field(ge=0, le=48)
    ending: float | None = Field(ge=-48, le=48)


@dataclass
class Profile:
    start: float
    summary: Summary
    # (seconds, semitones above the speaker's median). Gaps are unvoiced.
    points: list[tuple[float, float]]


def final_movement(t: np.ndarray, pitch: np.ndarray) -> float | None:
    # Last voiced phrase. Compare robust estimates at each end of its tail.
    cuts = np.flatnonzero(np.diff(t) > 0.18)
    first = int(cuts[-1] + 1) if cuts.size else 0
    first = max(first, int(np.searchsorted(t, t[-1] - 0.34)))
    tail = pitch[first:]
    if len(tail) < 11 or t[-1] - t[first] < 0.12:
        return None
    n = max(3, len(tail) // 3)
    return round(float(np.median(tail[-n:]) - np.median(tail[:n])), 2)


class Praat:
    def analyze(self, samples: np.ndarray, rate: int) -> Profile:
        if rate != 16000:
            factor = gcd(rate, 16000)
            samples = resample_poly(samples, 16000 // factor, rate // factor)
        frame = 160  # 10 ms
        count = len(samples) // frame
        if count < 20:
            raise BadTake("That was too short. Record the whole sentence.")
        frames = samples[: count * frame].reshape(count, frame)
        energy = np.sqrt(np.mean(frames**2, axis=1))
        loud = float(np.percentile(energy, 98))
        threshold = max(0.002, loud * 0.045)
        active = np.flatnonzero(median_filter(energy, size=5) > threshold)
        if len(active) < 16:
            raise BadTake(
                "I couldn't hear enough speech. Move closer to the microphone and try again."
            )
        start = int(active[0])
        stop = int(active[-1]) + 1
        signal = samples[start * frame : stop * frame]
        if np.mean(np.abs(signal) > 0.985) > 0.006:
            raise BadTake("The audio is clipping. Move a little farther from the microphone.")
        # Frames are centered relative to the original analysis window.
        track = parselmouth.Sound(signal, sampling_frequency=16000).to_pitch_ac(
            time_step=0.01,
            pitch_floor=65,
            pitch_ceiling=480,
            silence_threshold=0.04,
            voicing_threshold=0.5,
        )
        hz = track.selected_array["frequency"]
        times = track.xs()
        mask = (hz > 0) & (energy[start + (times * 100).astype(int)] > threshold)
        t, hz = times[mask], hz[mask]
        # An opening sound followed by quiet before the first pitched frame
        # is outside the phrase. Do not score that gap as a learner's pause.
        # Leave pitch and word timestamps on the original audio clock.
        if len(t):
            first_voiced = start + int(t[0] * 100)
            lead = active[active <= first_voiced]
            breaks = np.flatnonzero(np.diff(lead) > 12)
            if len(breaks):
                active = active[breaks[-1] + 1 :]
        if len(active) < 16 or len(t) < max(12, len(active) * 0.20):
            raise BadTake(
                "Pitch was hard to hear. Try again in a quieter place, with a clear speaking voice."
            )
        pitch = median_filter(12 * np.log2(hz / np.median(hz)), size=5)
        # Keep the boundaries of each voiced sound when thinning the plot.
        edges = np.diff(t) > 0.04
        keep = (np.arange(len(t)) % 3 == 0) | np.r_[edges, True] | np.r_[True, edges]
        points = [
            (round(float(x) + start / 100, 3), round(float(y), 2))
            for x, y in zip(t[keep], pitch[keep])
        ]
        low, high = np.percentile(pitch, [10, 90])
        speech_start = int(active[0])
        gap = int(np.max(np.diff(active)) - 1)
        summary = Summary(
            duration=(stop - speech_start) / 100,
            pause=gap / 100 if gap >= 25 else 0,
            spread=round(float(high - low), 2),
            ending=final_movement(t, pitch),
        )
        return Profile(speech_start / 100, summary, points)


@dataclass
class Cue:
    title: str
    text: str
    focus: str
    progress: str | None = None


def direction(value: float | None) -> str:
    if value is None:
        return "unclear"
    return "rising" if value >= 1.5 else "falling" if value <= -1.5 else "level"


def choose_cue(ref: Summary, take: Summary) -> Cue:
    ratio = take.duration / ref.duration
    gap = take.pause - ref.pause
    if ratio < 0.48 or ratio > 2:
        return Cue(
            "Check the full sentence",
            "The two clips differ a lot in length. Listen once more and repeat the whole line.",
            "duration",
        )
    if gap > 0.32:
        return Cue(
            "Shorten the pause",
            f"Your longest pause was {take.pause:.1f} s. Try joining the phrases more smoothly.",
            "pause",
        )
    if ref.ending is not None and take.ending is not None and abs(ref.ending - take.ending) > 2.3:
        source, yours = direction(ref.ending), direction(take.ending)
        if source != yours:
            action = {
                "rising": ("Lift the ending", "let your voice glide up on the last vowel"),
                "falling": ("Lower the ending", "let your voice settle down on the last vowel"),
                "level": ("Keep the ending steady", "hold a steadier pitch on the last vowel"),
            }[source]
            return Cue(
                action[0],
                f"Your ending was {yours}. To match the {source} example, {action[1]}.",
                "ending",
            )
    if ratio > 1.15 or ratio < 0.85:
        slower = ratio > 1
        return Cue(
            "Pick up the pace" if slower else "Give the words more time",
            f"Your take was {abs(take.duration - ref.duration):.1f} s {'longer' if slower else 'shorter'}. "
            + (
                "Try moving the unstressed words along."
                if slower
                else "Let the stressed vowels last a little longer."
            ),
            "duration",
        )
    if gap < -0.32:
        return Cue(
            "Leave a little space",
            f"The reference has a {ref.pause:.1f} s pause. Listen for the break and try it again.",
            "pause",
        )
    if ref.spread - take.spread > 2.0:
        return Cue(
            "Give your voice more movement",
            "Your pitch stayed in a narrower range. Lift the emphasized syllables slightly, then relax back down.",
            "spread",
        )
    if take.spread - ref.spread > 2.0:
        return Cue(
            "Soften the pitch changes",
            "Your voice moved through a wider range. Make the rises and falls a little smaller on the next try.",
            "spread",
        )
    if ref.ending is None or take.ending is None:
        return Cue(
            "Your timing is close",
            "The final sound was too short to compare pitch reliably. Listen back to the ending.",
            "duration",
        )
    return Cue(
        "Your pace and pitch range are close",
        "Play the clips back to back. Listen for where the speaker puts emphasis and try echoing it.",
        "match",
    )


class LocalCoach:
    def explain(self, ref: Summary, take: Summary, previous: Summary | None) -> Cue:
        cue = choose_cue(ref, take)
        if previous:
            last = choose_cue(ref, previous).focus
            if last != "match":
                target, before, now = (getattr(m, last) for m in (ref, previous, take))
                if None not in (target, before, now):
                    improvement = abs(target - before) - abs(target - now)
                    label = {
                        "duration": "Timing",
                        "pause": "Pause length",
                        "ending": "Ending pitch",
                        "spread": "Pitch range",
                    }[last]
                    if improvement > (0.1 if last in {"duration", "pause"} else 0.7):
                        cue.progress = f"{label} is closer than on your last take."
        return cue
