"""Opt-in sync on a trusted Tailscale Serve hop. No speech API writes to this store."""

import hashlib
import json
import os
import re
import sqlite3
import threading
import time
from contextlib import closing
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

MIB = 1024 * 1024
CHUNK = 4 * MIB
MAX_JSON = 12 * MIB
LIMITS = {"report": 8, "pair": 64, "words": 8, "pcm": 120, "video": 512}
KEY = re.compile(r"(report|pair|words|pcm|video)-[A-Za-z0-9_-]{1,128}")
IDENTIFIER = re.compile(r"[A-Za-z0-9_-]{1,120}")


def required(data: dict) -> set[str]:
    """Derive object names here so a partial transfer can never publish a lesson."""
    try:
        if set(data) != {"practice", "counts"} or not isinstance(
            data["practice"], dict
        ):
            raise ValueError
        if data["counts"] is not None and not isinstance(data["counts"], dict):
            raise ValueError
        practice = data["practice"]
        if not isinstance(practice["sessions"], list):
            raise TypeError
        names, files = set(), set()
        for row in practice["sessions"]:
            key = row["id"]
            if not IDENTIFIER.fullmatch(key) or key in names:
                raise ValueError
            names.add(key)
            if key.startswith("original-"):
                settings = row.get("daily")
                if settings is not None:
                    if not isinstance(settings, dict):
                        raise TypeError
                    for name in ("takeVolumeRevision", "videoVolumeRevision"):
                        revision = settings.get(name, 0)
                        if type(revision) is not int or not 0 <= revision < 2**53:
                            raise ValueError
                files.update(("pcm-" + key, "words-" + key))
                if row["original"]["video"]:
                    files.add("video-" + key)
            elif key not in {"lecture", "paper"} and not key.startswith("custom-"):
                raise ValueError
            if not isinstance(row["history"], list) or not isinstance(
                row["index"], int
            ):
                raise TypeError
            for index, entry in row["history"]:
                if (
                    not isinstance(index, int)
                    or index < 0
                    or not isinstance(entry, dict)
                ):
                    raise ValueError
                if "archiveId" in entry:
                    aid = entry["archiveId"]
                    if not IDENTIFIER.fullmatch(aid):
                        raise ValueError
                    files.update(("report-" + aid, "pair-" + aid))
        if practice["active"] not in names or not {"lecture", "paper"} <= names:
            raise ValueError
        return files
    except (TypeError, KeyError, ValueError) as exc:
        raise HTTPException(422, "Invalid practice library.") from exc


def restore_lesson_settings(data: dict, previous: dict) -> dict:
    """Keep volume choices when a client saves progress from an older copy."""
    known = {
        row["id"]: row["daily"]
        for row in previous["practice"]["sessions"]
        if isinstance(row.get("daily"), dict)
    }
    restored = {}
    for row in data["practice"]["sessions"]:
        old = known.get(row["id"])
        if not old or not row["id"].startswith("original-"):
            continue
        incoming = row.get("daily") or {}
        settings = {**old, **incoming}
        for key in ("takeVolume", "videoVolume"):
            revision = key + "Revision"
            prior = old.get(revision, 0)
            current = incoming.get(revision, 0)
            if type(prior) is int and prior > current and key in old:
                settings[key] = old[key]
                settings[revision] = prior
        if settings != incoming:
            row["daily"] = settings
            restored[row["id"]] = settings
    return restored


class Store:
    """One owner per database. Immutable files are uploaded before the SQLite commit."""

    def __init__(self, directory: Path, owner: str, origin: str):
        self.owner = owner
        self.origin = origin
        self.account = hashlib.sha256(owner.encode()).hexdigest()[:32]
        self.root = directory / self.account
        self.lock = threading.Lock()

    def allowed(self, request: Request) -> bool:
        # Uvicorn proxy_headers stays off. A direct tailnet client cannot claim
        # to be Serve by supplying identity or forwarded headers.
        return bool(
            self.owner
            and request.client
            and request.client.host == "127.0.0.1"
            and request.scope["server"][0] == "127.0.0.1"
            and request.headers.getlist("tailscale-user-login") == [self.owner]
            and request.headers.get("host") == self.origin.split("://")[1]
            and request.headers.get("sec-fetch-site", "same-origin")
            in ("same-origin", "none")
            and (
                request.method == "GET" or request.headers.get("origin") == self.origin
            )
        )

    def connect(self):
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        db = sqlite3.connect(self.root / "practice.sqlite3")
        db.execute(
            "CREATE TABLE IF NOT EXISTS library (id INTEGER PRIMARY KEY, version INTEGER, content TEXT)"
        )
        db.execute("CREATE TABLE IF NOT EXISTS files (name TEXT PRIMARY KEY)")
        return db

    def read(self, since: int):
        with self.lock, closing(self.connect()) as db:
            version, content = db.execute(
                "SELECT version, content FROM library WHERE id=1"
            ).fetchone() or (0, None)
            if since == version:
                return Response(status_code=204)
            return {
                "version": version,
                "data": json.loads(content) if content else None,
            }

    def commit(self, version: int, data: dict):
        files = required(data)
        with self.lock, closing(self.connect()) as db:
            with db:
                db.execute("BEGIN IMMEDIATE")
                current = db.execute(
                    "SELECT version, content FROM library WHERE id=1"
                ).fetchone()
                if version != (current[0] if current else 0):
                    raise HTTPException(409, "The library changed on another device.")
                old = {row[0] for row in db.execute("SELECT name FROM files")}
                missing = {}
                for key in files - old:
                    if not (self.root / key).is_file():
                        part = self.root / (key + ".part")
                        missing[key] = part.stat().st_size if part.exists() else 0
                if missing:
                    return {"missing": missing}
                restored = (
                    restore_lesson_settings(data, json.loads(current[1]))
                    if current
                    else {}
                )
                content = json.dumps(
                    data, ensure_ascii=True, separators=(",", ":"), allow_nan=False
                )
                db.execute(
                    "INSERT OR REPLACE INTO library VALUES (1, ?, ?)",
                    (version + 1, content),
                )
                db.executemany(
                    "INSERT INTO files VALUES (?)", ((key,) for key in files - old)
                )
                db.executemany(
                    "DELETE FROM files WHERE name=?", ((key,) for key in old - files)
                )
            # A failed commit leaves the previous generation playable. Clean
            # up superseded takes and abandoned transfers after publication.
            for key in old - files:
                (self.root / key).unlink(missing_ok=True)
            cutoff = time.time() - 86400
            for f in self.root.iterdir():
                if (
                    KEY.fullmatch(f.name.removesuffix(".part"))
                    and f.name not in files
                    and f.stat().st_mtime < cutoff
                ):
                    f.unlink(missing_ok=True)
            result = {"version": version + 1}
            if restored:
                result["restored"] = restored
            return result

    def append(self, key: str, size: int, offset: int, block: bytes):
        match = KEY.fullmatch(key)
        if (
            not match
            or offset < 0
            or not block
            or len(block) > CHUNK
            or not offset + len(block) <= size <= LIMITS[match[1]] * MIB
        ):
            raise HTTPException(422, "Invalid file or upload range.")
        with self.lock:
            self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
            final = self.root / key
            part = self.root / (key + ".part")
            if final.exists():
                if final.stat().st_size != size:
                    raise HTTPException(409, "File already exists.")
                return {"offset": size}
            if offset != (part.stat().st_size if part.exists() else 0):
                raise HTTPException(409, "Resume the upload at the server position.")
            with part.open("ab") as stream:
                stream.write(block)
                stream.flush()
                os.fsync(stream.fileno())
            end = offset + len(block)
            if end == size:
                part.replace(final)
            return {"offset": end}

    def download(self, key: str):
        if not KEY.fullmatch(key):
            raise HTTPException(404)
        with self.lock, closing(self.connect()) as db:
            if not db.execute("SELECT 1 FROM files WHERE name=?", (key,)).fetchone():
                raise HTTPException(404)
            path = self.root / key
            if not path.is_file():
                raise HTTPException(404)
            kind = key.split("-")[0]
            media_type = "application/octet-stream"
            if kind == "video":
                with path.open("rb") as stream:
                    signature = stream.read(4)
                media_type = (
                    "video/webm" if signature == b"\x1aE\xdf\xa3" else "video/mp4"
                )
            return FileResponse(path, media_type=media_type)


def authorized(request: Request):
    store = getattr(request.app.state, "sync", None)
    if not store or not store.allowed(request):
        raise HTTPException(403, "Sync requires the owner's private HTTPS connection.")
    return store


OwnerStore = Annotated[Store, Depends(authorized)]
router = APIRouter(prefix="/api/sync")


@router.get("")
def library(store: OwnerStore, since: int = -1):
    return store.read(since)


@router.post("")
def publish(body: dict, store: OwnerStore):
    if type(body.get("version")) is not int or not isinstance(body.get("data"), dict):
        raise HTTPException(422)
    try:
        return store.commit(body["version"], body["data"])
    except ValueError:
        raise HTTPException(422, "Invalid practice data.") from None


@router.put("/files/{key}")
async def upload(
    request: Request,
    key: str,
    size: int,
    offset: int,
    store: OwnerStore,
):
    length = request.headers.get("content-length", "")
    if not length.isdecimal() or len(length) > 8 or not 0 < int(length) <= CHUNK:
        raise HTTPException(413, "Send at most 4 MiB at a time.")
    if request.headers.get("content-type") != "application/octet-stream":
        raise HTTPException(415)
    return await run_in_threadpool(
        store.append, key, size, offset, await request.body()
    )


@router.get("/files/{key}")
def download(request: Request, key: str, store: OwnerStore):
    value = request.headers.get("range")
    if value and not re.fullmatch(r"bytes=\d{0,12}-\d{0,12}", value):
        raise HTTPException(416)
    return store.download(key)
