"""Offline pause experiment. Run from the repo root with python -m tools.probe_autostop.

Only generated speech enters the models. No HTTP, browser state, or saved takes.
"""

import argparse
import json
import re
from collections import Counter
from difflib import SequenceMatcher
from time import perf_counter

import numpy as np
from faster_whisper.vad import get_vad_model
from scipy.ndimage import median_filter
from scipy.signal import resample_poly

from coach.providers import KokoroVoice, Pronunciada, Whisper

RATE = 16000
FRAME = 512
# (reference, deliberate early stopping point, changed ending).
LINES = [
    ("Let's take the scenic route home.", "Let's take", "to school"),
    ("Thank you for the kind introduction.", "Thank you", "invitation"),
    (
        "Please hold your questions until the end of each talk.",
        "Please hold your questions",
        "day",
    ),
    ("Could you say that again?", "Could you", "slowly"),
    ("My office is on the second floor.", "My office", "street"),
    ("I'll call you as soon as I arrive.", "I'll call you", "leave"),
    (
        "When is the best time to give students feedback on their work?",
        "When is the best time",
        "writing",
    ),
    ("It was a pleasure to meet you.", "It was a pleasure", "them"),
    ("We need more time and they need more time.", "We need more time", "coffee"),
    ("The train leaves at eight thirty.", "The train leaves", "fifteen"),
    (
        "If you have a question, please raise your hand.",
        "If you have a question",
        "voice",
    ),
    ("Good morning.", "Good", "evening"),
]


def tokens(text):
    return re.findall(r"[a-z0-9]+", text.lower().replace("’", "").replace("'", ""))


def matches(reference, heard):
    expected, actual = tokens(reference), tokens(heard)
    blocks = SequenceMatcher(
        None, expected, actual, autojunk=False
    ).get_matching_blocks()
    coverage = sum(block.size for block in blocks) / len(expected)
    return actual[-2:] == expected[-2:] and coverage >= 0.8


def pauses(vad, signal):
    """Return last speech, check time and the next speech frame (for cancellation)."""
    state, cell = np.zeros((2, 1, 1, 128), dtype="f")
    data = np.pad(signal, (64, 0))
    pending = None
    last = voiced = 0
    for end in range(FRAME, len(signal) + 1, FRAME):
        window = data[end - FRAME : end + 64].reshape(1, -1)
        prob, state, cell = vad.run(None, {"input": window, "h": state, "c": cell})
        if prob.item() >= 0.5 or (voiced and prob.item() >= 0.30):
            if pending:
                yield *pending, end
                pending = None
            if voiced < 6 and end - last > RATE * 0.20:
                voiced = 0
            voiced += int(prob.item() >= 0.5)
            last = end
        if not pending and voiced >= 6 and end - last >= 12 * FRAME:
            pending = last, end
    if pending:
        yield *pending, None


def last_sound(samples):
    """Estimate the end of audible material in 10 ms frames."""
    frames = samples[: len(samples) // 160 * 160].reshape(-1, 160)
    rms = np.sqrt(np.mean(frames**2, axis=1))
    threshold = max(0.002, np.percentile(rms, 98) * 0.045, 2.5 * np.median(rms[-16:]))
    active = np.flatnonzero(median_filter(rms, size=5) > threshold)
    return (int(active[-1]) + 1) / 100 if len(active) else 0


def supported(scorer, samples, text):
    word = scorer.score((samples, RATE), text).words[-1]
    if word.omitted or not word.phones or word.phones[-1].end is None:
        return False
    return word.phones[-1].end <= last_sound(samples) + 0.06


def examples(engine, model, index, variant):
    text, early, substitute = LINES[index]
    prefix = " ".join(text.split()[:-1])
    voice = engine.voices[(index + 2 * variant) % len(engine.voices)]
    speed = (0.8, 1.0, 1.15)[(index + variant) % 3]

    def say(line):
        pcm, rate = engine.render(line, voice, speed)
        return resample_poly(pcm, RATE, rate).astype("f")

    full = say(text)
    yield "full", full
    yield "noisy", full
    yield "early", say(early + ".")
    yield "missing", say(prefix + ".")
    yield "changed", say(prefix + " " + substitute + ".")
    spans = model.align(full, RATE, text)
    if not spans[-1] or not spans[-1].bounds:
        raise ValueError(f"No last word timing for {text}")
    start, end = spans[-1].bounds
    cut = round((start + 0.30 * (end - start)) * RATE)
    yield "partial", full[:cut]
    if variant == 0:
        for name, word, seconds in [
            ("mid", len(spans) // 2, 1.6),
            ("late", -1, 2.4),
            ("brief", -1, 0.6),
        ]:
            position = round(spans[word].bounds[0] * RATE)
            gap = np.zeros(round(seconds * RATE), dtype="f")
            yield name, np.concatenate((full[:position], gap, full[position:]))


def evaluate(model, scorer, text, snapshot):
    # No reference prompt and no audio after the check time enters recognition.
    begin = perf_counter()
    segments, _ = model.transcribe(
        snapshot,
        language="en",
        beam_size=1,
        temperature=0.0,
        word_timestamps=False,
        vad_filter=False,
        condition_on_previous_text=False,
    )
    heard = " ".join(s.text for s in segments).strip()
    after_asr = perf_counter()
    match = matches(text, heard)
    acoustic = bool(supported(scorer, snapshot, text))
    return {
        "heard": heard,
        "tail": tokens(heard)[-1:] == tokens(text)[-1:],
        "match": match,
        "acoustic": acoustic,
        "hybrid": match and acoustic,
        "asr": after_asr - begin,
        "scoring": perf_counter() - after_asr,
    }


def simulate(vad, model, scorer, text, clip, end):
    events = []
    for last, stop, resume in pauses(vad, clip):
        decision = evaluate(model, scorer, text, clip[:stop])
        # Replay the clocks offline. Keep listening while the CPU checks the
        # snapshot. A new speech frame invalidates a pending stop.
        done = stop / RATE + decision["asr"] + decision["scoring"]
        fast = max(last / RATE + 0.8, done)
        patient = last / RATE + 3.0
        chosen = min(patient, fast) if decision["hybrid"] else patient
        events.append(
            {
                **decision,
                "last": last / RATE,
                "resume": resume / RATE if resume is not None else None,
                "fast": fast,
                "chosen": chosen,
            }
        )
    if not events:
        raise ValueError(f"Voice activity missed a test utterance for {text}")
    final = events[-1]

    # end is the last audible material on the clean fixture, used for evaluation only.
    # A stop before resumed speech on an internal pause counts as a cut.
    def cuts(when):
        return (
            any(when(e) < e["resume"] for e in events if e["resume"] is not None)
            or when(final) < end
        )

    return {
        "events": events,
        "cut_1.2": cuts(lambda event: event["last"] + 1.2),
        "cut_2.0": cuts(lambda event: event["last"] + 2),
        "cut_3.0": cuts(lambda event: event["last"] + 3),
        "cut_hybrid": cuts(lambda event: event["chosen"]),
        "delay": final["chosen"] - end,
        "delay_2.0": final["last"] + 2 - end,
    }


def run(details):
    engine, assessment = KokoroVoice(), Pronunciada()
    vad = get_vad_model().session
    recognizer = Whisper()
    sample, rate = engine.render("Ready to practice.", engine.voices[0], 1.0)
    sample = resample_poly(sample, RATE, rate)
    start = perf_counter()
    recognizer.transcribe(sample)
    print(
        "Whisper startup and first transcription (s)", round(perf_counter() - start, 3)
    )
    random = np.random.default_rng(42)
    rows = []
    for index, (text, _, _) in enumerate(LINES):
        for variant in range(2):
            for kind, raw in examples(engine, assessment, index, variant):
                clip = np.pad(raw, (RATE // 2, 4 * RATE))
                end = last_sound(clip)
                if kind == "noisy":
                    clip += random.normal(0, 0.007, len(clip)).astype("f")
                row = simulate(
                    vad, recognizer.model, assessment.scorer, text, clip, end
                )
                row.update(kind=kind, line=index, variant=variant)
                rows.append(row)
                if details:
                    print(json.dumps(row), flush=True)
    return rows


def summarize(rows):
    print(
        "Counts for each condition, including post-pause checks even if an earlier stop was possible"
    )
    for kind in sorted({row["kind"] for row in rows}):
        subset = [row for row in rows if row["kind"] == kind]
        counts = {
            field: sum(row["events"][-1][field] for row in subset)
            for field in ("tail", "match", "acoustic", "hybrid")
        }
        cuts = {
            key: sum(row[key] for row in subset)
            for key in ("cut_1.2", "cut_2.0", "cut_3.0", "cut_hybrid")
        }
        print(kind, len(subset), counts, cuts)
    events = [event for row in rows for event in row["events"]]
    print("Checks per fixture", Counter(len(row["events"]) for row in rows))
    for name in ("asr", "scoring"):
        print(
            name, "median / p95 (s)", np.percentile([e[name] for e in events], [50, 95])
        )
    for group in ({"full", "noisy"}, {"mid", "late", "brief"}):
        cases = [row for row in rows if row["kind"] in group]
        fast = sum(row["events"][-1]["hybrid"] for row in cases)
        print("Final matches", sorted(group), fast, "/", len(cases))
        for key in ("1.2", "2.0", "3.0", "hybrid"):
            retained = [row for row in cases if not row["cut_" + key]]
            delays = [
                row["delay"] if key == "hybrid" else row["delay_2.0"] + float(key) - 2
                for row in retained
            ]
            print(
                key,
                "retained",
                len(retained),
                "median / p95 (s)",
                np.percentile(delays, [50, 95]) if delays else "n/a",
            )
    for kind in ("full", "noisy", "mid", "late", "brief"):
        subset = [r for r in rows if r["kind"] == kind and not r["cut_hybrid"]]
        if subset:
            print(
                kind,
                "hybrid median / p95 (s)",
                np.percentile([r["delay"] for r in subset], [50, 95]),
                "two-second timer median (s)",
                np.median([r["delay_2.0"] for r in subset]),
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--details",
        action="store_true",
        help="Print generated cases and individual decisions",
    )
    summarize(run(parser.parse_args().details))
