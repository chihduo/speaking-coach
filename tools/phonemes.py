"""Wav2Vec2 on the Spark. Run this file from ~/coach with the isolated Python."""

import fcntl
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODEL = ROOT / "models/phonemes"
LIMIT = 1_440_000  # 45 seconds of mono 16 kHz signed 16-bit PCM


def validate(raw):
    if not 800 <= len(raw) <= LIMIT or len(raw) % 2:
        raise ValueError("Invalid PCM size")
    return raw


def decoder():
    import numpy as np
    import torch
    from transformers import Wav2Vec2ForCTC

    torch.set_num_threads(2)
    model = (
        Wav2Vec2ForCTC.from_pretrained(MODEL, local_files_only=True, weights_only=True)
        .eval()
        .to("cuda", dtype=torch.bfloat16)
    )
    symbols = {v: k for k, v in json.loads((MODEL / "vocab.json").read_text()).items()}

    @torch.inference_mode()
    def decode(raw):
        x = np.frombuffer(validate(raw), dtype="<i2").astype("float32") / 32768
        x = (x - x.mean()) / np.sqrt(x.var() + 1e-7)
        inputs = torch.as_tensor(x[None], device="cuda", dtype=torch.bfloat16)
        logits = model(inputs).logits[0].float()
        confidence, tokens = logits.softmax(dim=-1).max(dim=-1)
        # Greedy CTC. Keep the peak frame of each non-blank run so the host
        # can compare time locations without sending any reference text.
        peaks = []
        previous = None
        for frame, (token, prob) in enumerate(
            zip(tokens.tolist(), confidence.tolist())
        ):
            if token >= 4:
                if previous != token:
                    peaks.append([frame, symbols[token], prob])
                elif prob > peaks[-1][2]:
                    peaks[-1] = [frame, symbols[token], prob]
            previous = token
        return json.dumps(peaks, ensure_ascii=False, allow_nan=False).encode()

    return decode


def benchmark():
    # One persistent process, identical inference to the interactive worker.
    decode = decoder()
    source = sys.stdin.buffer
    while header := source.read(4):
        length = int.from_bytes(header, "big")
        if len(header) != 4 or not 800 <= length <= LIMIT:
            raise ValueError("Invalid frame")
        data = source.read(length)
        if len(data) != length:
            raise ValueError("Truncated frame")
        sys.stdout.buffer.write(decode(data) + b"\n")
        sys.stdout.buffer.flush()


SOCKET_DIR = ROOT / "run" / "phones"
ADDRESS = str(SOCKET_DIR / "model.sock")


def serve():
    # One GPU process, local Unix socket only. The lock also protects against
    # accidentally starting a second copy over a live socket.
    with (SOCKET_DIR / "gpu.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        decode = decoder()
        Path(ADDRESS).unlink(missing_ok=True)
        with socket.socket(socket.AF_UNIX) as server:
            server.bind(ADDRESS)
            server.listen(2)
            server.settimeout(1800)
            try:
                while True:
                    try:
                        connection, _ = server.accept()
                    except TimeoutError:
                        return
                    with connection:
                        try:
                            connection.settimeout(6)
                            with connection.makefile("rb") as f:
                                raw = f.read(LIMIT + 1)
                            try:
                                connection.sendall(decode(raw))
                            finally:
                                del raw
                        except (OSError, ValueError, RuntimeError):
                            pass
            finally:
                Path(ADDRESS).unlink(missing_ok=True)


def request():
    raw = validate(sys.stdin.buffer.read(LIMIT + 1))
    with socket.socket(socket.AF_UNIX) as connection:
        connection.settimeout(10)
        with (SOCKET_DIR / "start.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            try:
                connection.connect(ADDRESS)
            except (FileNotFoundError, ConnectionRefusedError):
                subprocess.run(
                    [
                        "tmux",
                        "-L",
                        "coach",
                        "new-session",
                        "-d",
                        "-s",
                        "phones",
                        "-c",
                        str(ROOT),
                        "exec ./phoneme-env/bin/python -I phonemes.py serve",
                    ],
                    check=True,
                )
                for _ in range(100):
                    time.sleep(0.1)
                    try:
                        connection.connect(ADDRESS)
                        break
                    except (FileNotFoundError, ConnectionRefusedError):
                        continue
                else:
                    raise TimeoutError()
        connection.sendall(raw)
        connection.shutdown(socket.SHUT_WR)
        with connection.makefile("rb") as f:
            sys.stdout.buffer.write(f.read(131072))


if __name__ == "__main__":
    os.umask(0o077)
    os.chdir(ROOT)
    os.environ.update(
        HOME=str(ROOT),
        XDG_CACHE_HOME=str(ROOT / "cache"),
        TMPDIR=str(ROOT / "tmp"),
        HF_HUB_OFFLINE="1",
        HF_HUB_DISABLE_TELEMETRY="1",
    )
    if sys.argv[1:] == ["benchmark"]:
        benchmark()
    else:
        SOCKET_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
        SOCKET_DIR.chmod(0o700)
        if sys.argv[1:] == ["serve"]:
            serve()
        elif len(sys.argv) == 1:
            try:
                request()
            except (OSError, ValueError, subprocess.SubprocessError):
                sys.exit("Sound check unavailable")
        else:
            sys.exit("Unknown operation")
