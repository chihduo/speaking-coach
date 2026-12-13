"""Run python -m coach.models once to download and validate local speech assets."""

import shutil
import tempfile
from hashlib import file_digest
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent
DIRECTORY = ROOT / "models"
RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
HASHES = {
    "kokoro-v1.0.onnx": "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}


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
    for name, digest in HASHES.items():
        path = DIRECTORY / name
        if not verified(path, digest):
            print(f"Downloading {name}", flush=True)
            with tempfile.TemporaryDirectory(dir=DIRECTORY) as tmp:
                download = Path(tmp) / name
                with (
                    urlopen(f"{RELEASE}/{name}", timeout=90) as response,
                    download.open("wb") as out,
                ):
                    shutil.copyfileobj(response, out)
                if not verified(download, digest):
                    raise RuntimeError(f"Checksum mismatch for {name}")
                download.replace(path)
        print(f"Verified {name}")
