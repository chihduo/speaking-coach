"""Private one-request bridge on DGX Spark. Invoke over SSH with JSON on stdin."""

import fcntl
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BINARY = ROOT / "runtime/bin/ollama"
LISTEN = "127.0.0.1:11981"
URL = "http://" + LISTEN
CLIENT = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def serve():
    for d in ("models", "tmp", "cache", "config"):
        (ROOT / d).mkdir(exist_ok=True)
    os.environ.update(
        HOME=str(ROOT),
        OLLAMA_HOST=LISTEN,
        OLLAMA_NO_CLOUD="1",
        OLLAMA_MODELS=str(ROOT / "models"),
        OLLAMA_KEEP_ALIVE="20m",
        OLLAMA_CONTEXT_LENGTH="8192",
        OLLAMA_DEBUG="false",
        TMPDIR=str(ROOT / "tmp"),
        XDG_CACHE_HOME=str(ROOT / "cache"),
        XDG_CONFIG_HOME=str(ROOT / "config"),
    )
    with open(os.devnull, "wb") as quiet:
        os.dup2(quiet.fileno(), 1)
        os.dup2(quiet.fileno(), 2)
    os.execv(BINARY, [str(BINARY), "serve"])


def running():
    try:
        with CLIENT.open(URL + "/api/version", timeout=2) as response:
            return bool(json.load(response).get("version"))
    except OSError:
        return False


def generate():
    # Input is a fixed coaching request assembled by the trusted app server.
    body = json.loads(sys.stdin.buffer.read(32768))
    if body["model"] != "qwen3:14b" or body.get("stream") is not False:
        raise ValueError()
    # Only one load per cold start, including after a reboot.
    with (ROOT / "start.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not running():
            subprocess.run(
                [
                    "tmux",
                    "-L",
                    "coach",
                    "new-session",
                    "-d",
                    "-s",
                    "inference",
                    "-c",
                    str(ROOT),
                    "exec /usr/bin/python3 -I worker.py serve",
                ],
                check=True,
            )
            for _ in range(50):
                time.sleep(0.2)
                if running():
                    break
            else:
                raise TimeoutError()
    req = urllib.request.Request(
        URL + "/api/chat",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    # The first GB10 request after a fresh installation compiles CUDA kernels.
    with CLIENT.open(req, timeout=145) as response:
        result = json.load(response)
    if not result.get("done") or result.get("done_reason") == "length":
        raise ValueError()
    print(result["message"]["content"])


if __name__ == "__main__":
    os.umask(0o077)
    os.chdir(ROOT)
    if sys.argv[1:] == ["serve"]:
        serve()
    else:
        try:
            generate()
        except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
            # Keep model and request contents out of the process log.
            sys.exit("Coach request unavailable")
