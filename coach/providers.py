"""Provider construction is separate from the HTTP layer. No runtime downloads."""

import logging
import tomllib
from dataclasses import dataclass
from threading import Lock
from typing import Protocol

import numpy as np

from .analysis import Cue, LocalCoach, Praat, Profile, Summary
from .ending import SoundTiming
from .models import DIRECTORY, ROOT, check_models
from .original import TimedWord, Whisper
from .pronunciation import Pronunciada, Review, Span


@dataclass(frozen=True)
class Voice:
    id: str
    name: str
    locale: str


class Speaker(Protocol):
    voices: tuple[Voice, ...]

    def render(
        self, text: str, voice: Voice, speed: float
    ) -> tuple[np.ndarray, int]: ...


class Acoustics(Protocol):
    def analyze(self, samples: np.ndarray, rate: int) -> Profile: ...


class Pronunciation(Protocol):
    locales: tuple[str, ...]

    def align(self, samples: np.ndarray, rate: int, text: str) -> list[Span | None]: ...

    def check_ending(self, samples: np.ndarray, text: str) -> SoundTiming: ...

    def assess(
        self, samples: np.ndarray, rate: int, text: str, *, check=None
    ) -> Review: ...


class Transcription(Protocol):
    def recognize(self, samples: np.ndarray) -> str: ...

    def transcribe(self, samples: np.ndarray) -> list[TimedWord]: ...


class Coach(Protocol):
    def explain(self, ref: Summary, take: Summary, previous: Summary | None) -> Cue: ...


class KokoroVoice:
    voices = (
        Voice("af_bella", "Bella", "en-US"),
        Voice("am_michael", "Michael", "en-US"),
        Voice("af_heart", "Heart", "en-US"),
        Voice("bf_emma", "Emma", "en-GB"),
        Voice("bm_george", "George", "en-GB"),
    )

    def __init__(self):
        check_models()
        import onnxruntime as ort
        from kokoro_onnx import Kokoro

        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        options.inter_op_num_threads = 1
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.lock = Lock()
        session = ort.InferenceSession(
            str(DIRECTORY / "kokoro-v1.0.onnx"),
            options,
            providers=["CPUExecutionProvider"],
        )
        self.engine = Kokoro.from_session(session, str(DIRECTORY / "voices-v1.0.bin"))

    def render(self, text, voice, speed):
        with self.lock:
            text = text.replace("’", "'").replace("—", ", ")
            pcm, rate = self.engine.create(
                text, voice=voice.id, speed=speed, lang=voice.locale.lower()
            )
        peak = float(np.max(np.abs(pcm)))
        return pcm * (0.9 / max(0.1, peak)), rate


# Only local adapters are registered here. A future remote adapter needs a
# separate enablement and budget gate, including for a provider's free tier.
LOCAL = {
    "voice": {"kokoro-onnx": KokoroVoice},
    "acoustics": {"praat": Praat},
    "coach": {"rules": LocalCoach},
    "transcription": {"whisper": Whisper, "off": lambda: None},
    "pronunciation": {"pronunciada": Pronunciada, "off": lambda: None},
}


@dataclass
class Providers:
    voice: Speaker
    acoustics: Acoustics
    coach: Coach
    default_voice: str
    speed: float
    pronunciation: Pronunciation | None = None
    pronunciation_unavailable: bool = False
    transcription: Transcription | None = None


def build_providers(config=None):
    if config is None:
        path = ROOT / "config" / "local.toml"
        if not path.exists():
            path = ROOT / "config" / "local.example.toml"
        with path.open("rb") as stream:
            config = tomllib.load(stream)
    selection = config["providers"]
    practice = config["practice"]
    if config["cloud"]["enabled"] or practice["save_recordings"]:
        raise ValueError("Only local, in-memory practice is supported.")
    if any(selection[key] not in choices for key, choices in LOCAL.items()):
        raise ValueError("Unknown provider. Check config/local.toml.")
    instances = {}
    for name, choices in LOCAL.items():
        try:
            instances[name] = choices[selection[name]]()
        except Exception:
            if name != "pronunciation":
                raise
            logging.getLogger(__name__).warning(
                "Word feedback unavailable. Install dependencies and run python -m coach.models."
            )
            instances["pronunciation_unavailable"] = True
    voice = next(
        v for v in instances["voice"].voices if v.locale == practice["language"]
    )
    return Providers(**instances, default_voice=voice.id, speed=practice["speed"])
