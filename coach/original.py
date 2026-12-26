"""Local recognition and pitch-preserving playback for original speech."""

import math
import subprocess
from dataclasses import dataclass
from threading import Lock

import numpy as np

from .models import WHISPER_DIR, WHISPER_HASHES, verified


@dataclass(frozen=True)
class TimedWord:
    text: str
    start: float
    end: float


class Whisper:
    """Load the pinned English model on first use. Never fetch files at runtime."""

    def __init__(self):
        self.lock = Lock()
        self.model = None

    def _load(self):
        if self.model is None:
            if not all(
                verified(WHISPER_DIR / name, digest)
                for name, digest in WHISPER_HASHES.items()
            ):
                raise RuntimeError("Install the local Whisper model.")
            from faster_whisper import WhisperModel

            self.model = WhisperModel(
                str(WHISPER_DIR),
                device="cpu",
                compute_type="int8",
                cpu_threads=6,
                local_files_only=True,
            )

    def recognize(self, samples: np.ndarray) -> str:
        """Read the take without prompting the model with the expected words."""
        with self.lock:
            self._load()
            segments, _ = self.model.transcribe(
                samples,
                language="en",
                beam_size=1,
                temperature=0.0,
                word_timestamps=False,
                vad_filter=False,
                condition_on_previous_text=False,
            )
            return " ".join(s.text for s in segments).strip()

    def transcribe(self, samples: np.ndarray) -> list[TimedWord]:
        with self.lock:
            self._load()
            segments, _ = self.model.transcribe(
                samples,
                language="en",
                word_timestamps=True,
                beam_size=3,
                temperature=0.0,
                condition_on_previous_text=False,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 650},
            )
            # Iterating the generator performs inference. Keep it inside the lock.
            words = []
            duration = len(samples) / 16000
            for segment in segments:
                for word in segment.words or []:
                    if not word.word.strip() or not (
                        math.isfinite(word.start) and math.isfinite(word.end)
                    ):
                        continue
                    start = max(0, word.start)
                    end = min(duration, word.end)
                    if start < duration and end >= start:
                        words.append(TimedWord(word.word.strip(), start, end))
            return words


def change_speed(samples: np.ndarray, speed: float) -> np.ndarray:
    # The only input accepted here is bounded raw PCM, never a URL or container.
    if speed == 1:
        return samples
    result = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-f",
            "f32le",
            "-ar",
            "16000",
            "-ac",
            "1",
            "-i",
            "pipe:0",
            "-af",
            f"atempo={speed}",
            "-f",
            "f32le",
            "pipe:1",
        ],
        input=samples.astype("<f4", copy=False).tobytes(),
        capture_output=True,
        check=True,
        timeout=10,
    )
    return np.frombuffer(result.stdout, dtype="<f4")
