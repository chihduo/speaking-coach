"""Associate independent CTC spikes with Pronunciada timings, without using text."""

import math


def validate_peaks(peaks, samples):
    # The worker uses a 400-sample receptive field and a 320-sample stride.
    frames = (samples - 400) // 320 + 1
    if not isinstance(peaks, list) or len(peaks) > frames:
        raise ValueError("Invalid peak count")
    previous = -1
    for frame, symbol, confidence in peaks:
        if (
            type(frame) is not int
            or not previous < frame < frames
            or not isinstance(symbol, str)
            or not 1 <= len(symbol) <= 16
            or type(confidence) not in (int, float)
            or not 0 <= confidence <= 1
        ):
            raise ValueError("Invalid phoneme peak")
        previous = frame
    return peaks


def center(start, end):
    """An omitted phone may have a zero-duration placeholder at its neighbor."""
    if start is None or end is None or not 0 <= start < end < math.inf:
        return None
    return (start + end) / 2


def matches(centers, peaks):
    """Match only mutual nearest neighbors. Ties, reused peaks and gaps abstain."""
    times = [frame * 0.02 + 0.0125 for frame, _, _ in peaks]

    def nearest(t, candidates):
        distances = [
            (abs(t - at), i) for i, at in enumerate(candidates) if at is not None
        ]
        if not distances:
            return None
        delta, index = min(distances)
        if delta > 0.06 or sum(math.isclose(d, delta) for d, _ in distances) != 1:
            return None
        return index

    for i, center in enumerate(centers):
        j = nearest(center, times) if center is not None else None
        if j is not None and nearest(times[j], centers) == i:
            _, symbol, confidence = peaks[j]
            # Collapse vowel length for the US inventory. Never feed arbitrary
            # remote text to the UI, which only displays its own target.
            symbol = symbol.removesuffix("ː")
            yield {"ɫ": "l"}.get(symbol, symbol), confidence
        else:
            yield None, 0.0


def candidate(prob, score):
    """Use the phone score only as support for a tentative target match."""
    if prob is None or score is None or not 0.1 < prob < 0.9 or not 0.80 <= score <= 1:
        return None
    if prob >= 0.5 and score >= 0.85:
        return "local"
    return "check"


def corroborates(expected, peak):
    symbol, confidence = peak
    return confidence >= 0.5 and symbol == ("l" if expected == "ɫ" else expected)
