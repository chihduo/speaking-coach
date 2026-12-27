"""Offline IPA check on public SpeechOcean762. See docs/ipa-study.md."""

import argparse
import io
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import soundfile as sf

from coach.models import WORD_MODEL
from coach.pronunciation import review, sound_pair

DATA = Path("models/ipa-study")
SCORER = None


def corpus(split):
    import pyarrow.parquet as pq

    rows = pq.ParquetFile(DATA / f"{split}.parquet")
    for batch in rows.iter_batches(64):
        for row in batch.to_pylist():
            pcm, rate = sf.read(io.BytesIO(row["audio"]["bytes"]), dtype="int16")
            assert rate == 16000 and pcm.ndim == 1
            yield row, pcm


def initialize():
    from pronunciada import Scorer

    global SCORER
    os.environ["PRONUNCIADA_BACKBONE"] = str(WORD_MODEL)
    SCORER = Scorer("en", precision="q4", threads=2, cache_size=0)


def local(item):
    row, pcm = item
    audio = (pcm.astype("float32") / 32768, 16000)
    text = row["text"].lower()
    result = SCORER.score(audio, text)
    if (result.audio or {}).get("retry_recommended"):
        return None
    graded = review(result, SCORER.timings(audio, text, short_word=0, padding=0.045))
    if graded.status != "ready":
        return None
    words = []
    for wi, w in enumerate(graded.words):
        if not w:
            words.append(None)
            continue
        sounds = []
        for pi, (sound, ph) in enumerate(
            zip(w.sounds, result.words[wi].phones, strict=True)
        ):
            prob, _ = sound_pair(result, wi, pi, ph) or (None, None)
            sounds.append(
                {
                    "expected": sound.expected,
                    "detected": sound.detected,
                    "p": prob,
                    "score": ph.score,
                    "start": ph.start,
                    "end": ph.end,
                }
            )
        words.append({"text": w.text, "grade": w.grade, "sounds": sounds})
    return words


def baseline(split, workers):
    start = time.monotonic()
    with (
        ProcessPoolExecutor(workers, initializer=initialize) as pool,
        (DATA / f"{split}.local").open("w") as f,
    ):
        for i, words in enumerate(pool.map(local, corpus(split), chunksize=8), 1):
            print(json.dumps(words, ensure_ascii=False), file=f)
            if i % 250 == 0:
                print(split, i, round(time.monotonic() - start, 1), flush=True)
                f.flush()


def on_spark(split):
    import subprocess

    from coach.spark import Spark

    spark = Spark.configured()
    if spark is None:
        raise ValueError("Configure config/spark.toml for the benchmark")
    cmd = [
        *spark.command[:-1],
        "exec ./coach/phoneme-env/bin/python -I ./coach/phonemes.py benchmark",
    ]
    start = time.monotonic()
    dest = DATA / f"{split}.peaks"
    done = len(dest.read_text().splitlines()) if dest.exists() else 0
    with (
        subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc,
        dest.open("a") as f,
    ):
        for i, (_, pcm) in enumerate(corpus(split), 1):
            if i <= done:
                continue
            raw = pcm.astype("<i2", copy=False).tobytes()
            proc.stdin.write(len(raw).to_bytes(4, "big") + raw)
            proc.stdin.flush()
            peaks = json.loads(proc.stdout.readline())
            print(json.dumps(peaks, ensure_ascii=False), file=f, flush=True)
            if i % 250 == 0 or i == done + 1:
                print(split, i, round(time.monotonic() - start, 1), flush=True)
        proc.stdin.close()
        if proc.wait() != 0:
            raise RuntimeError("Spark worker failed")


# SpeechOcean uses ARPAbet without separate entries for the two AH vowels,
# the two rhotic vowels, or dark L. Ignore stress digits for this comparison.
ARPABET = {
    "AA": "ɑ",
    "AE": "æ",
    "AH": "ə",
    "AO": "ɔ",
    "AW": "aʊ",
    "AY": "aɪ",
    "B": "b",
    "CH": "tʃ",
    "D": "d",
    "DH": "ð",
    "EH": "ɛ",
    "ER": "ɝ",
    "EY": "eɪ",
    "F": "f",
    "G": "ɡ",
    "HH": "h",
    "IH": "ɪ",
    "IY": "i",
    "JH": "dʒ",
    "K": "k",
    "L": "l",
    "M": "m",
    "N": "n",
    "NG": "ŋ",
    "OW": "oʊ",
    "OY": "ɔɪ",
    "P": "p",
    "R": "ɹ",
    "S": "s",
    "SH": "ʃ",
    "T": "t",
    "TH": "θ",
    "UH": "ʊ",
    "UW": "u",
    "V": "v",
    "W": "w",
    "Y": "j",
    "Z": "z",
    "ZH": "ʒ",
}


def normalize(symbol):
    return {"ʌ": "ə", "ɚ": "ɝ", "ɫ": "l"}.get(symbol, symbol)


def label(word, truth):
    """Use only corresponding phones. Never shift labels across a boundary."""
    if word["text"].casefold() != truth["text"].casefold():
        return
    targets = [ARPABET[phone.rstrip("012")] for phone in truth["phones"]]
    if targets != [normalize(s["expected"]) for s in word["sounds"]]:
        return
    mistakes = {m["index"]: m for m in truth["mispronunciations"]}
    for pi, sound in enumerate(word["sounds"]):
        rating = truth["phones-accuracy"][pi]
        mistake = mistakes.get(pi)
        sound["rating"] = rating
        if mistake:
            # Unknown sounds, deletions and distortions have no exact IPA label.
            assert ARPABET.get(mistake["canonical-phone"]) == targets[pi]
            sound["label"] = ARPABET.get(mistake["pronounced-phone"])
            sound["marked"] = True
        elif rating == 2:
            sound["label"] = targets[pi]


def records(split):
    import pyarrow.parquet as pq

    path = DATA / f"{split}.parquet"
    rows = pq.read_table(path, columns=["words", "speaker"]).to_pylist()
    local_results = (DATA / f"{split}.local").read_text().splitlines()
    results = (DATA / f"{split}.peaks").read_text().splitlines()
    for row, raw, peaks in zip(rows, local_results, results, strict=True):
        words = json.loads(raw)
        if not words:
            continue
        if len(words) == len(row["words"]):
            for word, truth in zip(words, row["words"], strict=True):
                if word:
                    label(word, truth)
        yield row["speaker"], [w for w in words if w], json.loads(peaks)


def report(split):
    from coach.phonemes import candidate, center, corroborates, matches

    rows = list(records(split))
    words = [w for _, line, _ in rows for w in line]
    phones = [s for w in words for s in w["sounds"]]
    unclear = [s for s in phones if not s["detected"]]
    checked = 0
    for _, line, peaks in rows:
        sounds = [s for w in line for s in w["sounds"]]
        centers = [center(s["start"], s["end"]) for s in sounds]
        for s, peak in zip(sounds, matches(centers, peaks), strict=True):
            rule = candidate(s["p"], s["score"]) if not s["detected"] else None
            s["local"] = rule == "local"
            s["check"] = rule == "check"
            s["extra"] = s["check"] and corroborates(s["expected"], peak)
        checked += any(s["check"] for s in sounds)

    speakers = len({r[0] for r in rows})
    missing = sum(s["p"] is None for s in unclear)
    print(
        f"{split} {len(rows)} ready, {speakers} speakers, {checked} eligible for Spark"
    )
    print(
        f"{len(words)} words, {len(phones)} phones, {len(unclear)} unclear, {missing} without evidence"
    )
    for which in ("baseline", "local", "both"):

        def unknown(s, which=which):
            if s["detected"]:
                return False
            return which == "baseline" or (
                not s["local"] and (which == "local" or not s["extra"])
            )

        print(
            which,
            "unclear sounds",
            sum(map(unknown, phones)),
            "words",
            sum(any(map(unknown, w["sounds"])) for w in words),
        )

    def metrics(name, group):
        rated = [s for s in group if "rating" in s]
        labeled = [s for s in rated if s.get("label")]
        matches_label = sum(s["label"] == normalize(s["expected"]) for s in labeled)
        full = sum(s["rating"] == 2 for s in rated)
        high = sum(s["rating"] >= 1.6 for s in rated)
        marked = sum(bool(s.get("marked")) for s in rated)
        print(
            f"{name} {len(group)} comparable {len(rated)} full {full} >=1.6 {high} "
            f"marked {marked} match {matches_label}/{len(labeled)}"
        )

    metrics("all unclear", unclear)
    metrics("contrast >=.6", [s for s in unclear if (s["p"] or 0) >= 0.6])
    metrics(
        "score >=.8 and contrast >=.5",
        [s for s in unclear if (s["p"] or 0) >= 0.5 and (s["score"] or 0) >= 0.8],
    )
    metrics("local", [s for s in unclear if s["local"]])
    metrics("all candidates for second opinion", [s for s in unclear if s["check"]])
    metrics("Spark extra", [s for s in unclear if s["extra"]])
    metrics("local + Spark", [s for s in unclear if s["local"] or s["extra"]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["local", "spark", "report"])
    parser.add_argument("--split", choices=["train", "test", "both"], default="both")
    parser.add_argument("--workers", type=int, default=5)
    args = parser.parse_args()
    for split in ("train", "test") if args.split == "both" else (args.split,):
        if args.action == "local":
            baseline(split, args.workers)
        elif args.action == "spark":
            on_spark(split)
        else:
            report(split)
