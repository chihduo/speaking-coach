"""Run python -m coach.models once to download and validate local speech assets."""

import shutil
import tempfile
from hashlib import file_digest
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent
DIRECTORY = ROOT / "models"
RELEASE = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
)
HASHES = {
    "kokoro-v1.0.onnx": "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}


# Pronunciada's 52 MB ZIPA English scoring backbone, pinned to the tested release.
WORD_MODEL = DIRECTORY / "zipa-small-crctc-500k.q4.onnx"
WORD_URL = (
    "https://huggingface.co/kimitonatsu/pronunciada/resolve/"
    "5859863ba5b627e5690c5ac707be723af2ea2f7f/zipa-small-crctc-500k/model.q4.onnx"
)
WORD_SHA256 = "17156f4e9342140d795fc24f65637a51109a0c5f4958771801f5fbfa4dc042d5"


def verified(path: Path, digest: str):
    if not path.is_file():
        return False
    with path.open("rb") as file:
        return file_digest(file, "sha256").hexdigest() == digest


def check_models():
    for name, digest in HASHES.items():
        if not verified(DIRECTORY / name, digest):
            raise RuntimeError(
                f"Missing or invalid {name}. Run python -m coach.models and restart."
            )


if __name__ == "__main__":
    DIRECTORY.mkdir(exist_ok=True)
    assets = [
        (DIRECTORY / name, f"{RELEASE}/{name}", digest)
        for name, digest in HASHES.items()
    ]
    assets.append((WORD_MODEL, WORD_URL, WORD_SHA256))
    for path, url, digest in assets:
        name = path.name
        if not verified(path, digest):
            print(f"Downloading {name}", flush=True)
            with tempfile.TemporaryDirectory(dir=DIRECTORY) as tmp:
                download = Path(tmp) / name
                with (
                    urlopen(url, timeout=90) as response,
                    download.open("wb") as out,
                ):
                    shutil.copyfileobj(response, out)
                if not verified(download, digest):
                    raise RuntimeError(f"Checksum mismatch for {name}")
                download.replace(path)
        print(f"Verified {name}")
