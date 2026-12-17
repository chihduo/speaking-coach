"""Loopback browser fixtures. Only the sync test sends the simulated owner header."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from fastapi.staticfiles import StaticFiles

from coach.server import app
from coach.sync import Store

if __name__ == "__main__":
    with TemporaryDirectory(prefix="coach-sync-test-") as directory:
        app.state.sync = Store(
            Path(directory), "demo@example.test", "http://127.0.0.1:8766"
        )
        if dist := os.getenv("COACH_TEST_DIST"):
            app.routes[-1].app = StaticFiles(directory=dist, html=True)
        uvicorn.run(
            app,
            host="127.0.0.1",
            port=8766,
            proxy_headers=False,
            access_log=False,
            log_level="warning",
        )
