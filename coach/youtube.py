"""Import one requested, public English lesson. No credentials or server-side media cache."""

import html
import json
import math
import re
import secrets
import shutil
import subprocess
from urllib.parse import parse_qs, urlsplit

import httpx
from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from .models import ROOT

DEFAULT_HEIGHT = 720
MAX_BYTES = 512 * 1024 * 1024
MAX_CAPTIONS = 8 * 1024 * 1024
MODES = json.loads((ROOT / "config/practice-modes.json").read_text(encoding="utf-8"))
PLAYLISTS = {
    mode["id"]: tuple(source["id"] for source in mode["playlists"])
    for mode in MODES
    if mode["kind"] == "playlist" and mode.get("enabled", True)
}
DAILY_SECONDS = 65 * 60


class Video(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{11}$")


def available():
    return shutil.which("yt-dlp") is not None


def playlist(module: str = "daily"):
    """Refresh just the public index. Media imports remain single-video requests."""
    sources = PLAYLISTS.get(module)
    if not sources:
        raise HTTPException(404, "Unknown practice course.")
    # Preserve playlist order and the first occurrence of each video. If one
    # source fails, leave the client's last complete catalog intact.
    combined = {}
    for source in sources:
        for lesson in _playlist(source):
            combined.setdefault(lesson["id"], lesson)
    return list(combined.values())


def _playlist(playlist_id: str):
    try:
        result = subprocess.run(
            [
                "yt-dlp",
                "--ignore-config",
                "--no-plugin-dirs",
                "--no-cache-dir",
                "--flat-playlist",
                "--playlist-end",
                "500",
                "--socket-timeout",
                "12",
                "--retries",
                "1",
                "--extractor-retries",
                "1",
                "--skip-download",
                "--dump-single-json",
                "--",
                "https://www.youtube.com/playlist?list=" + playlist_id,
            ],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=45,
            check=True,
        )
        items = {}
        for entry in json.loads(result.stdout)["entries"]:
            if not isinstance(entry, dict):
                continue
            key = entry.get("id")
            duration = entry.get("duration")
            title = entry.get("title")
            if (
                re.fullmatch(r"[\w-]{11}", key or "", re.ASCII)
                and isinstance(title, str)
                and title.strip()
                and isinstance(duration, (float, int))
                and 0 < duration < 86400
                and key not in items
            ):
                items[key] = {
                    "id": key,
                    "title": title.strip()[:160],
                    "duration": round(duration),
                }
        if items:
            return list(items.values())
    except (
        OSError,
        subprocess.SubprocessError,
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
    ):
        pass
    raise HTTPException(
        502, "Couldn’t refresh the course. Your saved lessons are still available."
    )


def thumbnail(video: Video):
    # Keep the browser private and the same-origin image policy intact.
    try:
        with httpx.stream(
            "GET",
            f"https://i.ytimg.com/vi/{video.id}/mqdefault.jpg",
            timeout=6,
            follow_redirects=False,
        ) as response:
            response.raise_for_status()
            data = bytearray()
            for block in response.iter_bytes():
                if len(data) + len(block) > 512 * 1024:
                    break
                data.extend(block)
            else:
                if data.startswith(b"\xff\xd8"):
                    return bytes(data)
    except httpx.HTTPError:
        pass
    raise HTTPException(404, "Thumbnail unavailable.")


def metadata(video_id: str, limit: int = 3600):
    # Accept an ID, never a URL, playlist, user options or local configuration.
    # Have yt-dlp resolve and verify the actual MP4 streams we will use.
    # Its default selection can be a different protocol or codec.
    picture = "bestvideo[protocol=https][ext=mp4][vcodec^=avc][height<=720]"
    audio = "bestaudio[protocol=https][ext=m4a][language^=?en]"
    combined = "best[protocol=https][ext=mp4][vcodec^=avc][height<=720]"
    result = subprocess.run(
        [
            "yt-dlp",
            "--ignore-config",
            "--no-plugin-dirs",
            "--no-playlist",
            "--no-cache-dir",
            "--js-runtimes",
            "node",
            "--socket-timeout",
            "12",
            "--retries",
            "1",
            "--extractor-retries",
            "1",
            "--skip-download",
            *(
                ["--check-formats", "-f", f"{picture}+{audio}/{combined}"]
                if limit == DAILY_SECONDS
                else []
            ),
            "--dump-single-json",
            "--",
            "https://www.youtube.com/watch?v=" + video_id,
        ],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=60,
        check=True,
    )
    info = json.loads(result.stdout)
    if (
        info.get("id") != video_id
        or info.get("availability") != "public"
        or info.get("is_live")
        or info.get("live_status") in {"is_upcoming", "post_live"}
        or info.get("age_limit", 0) >= 18
    ):
        raise HTTPException(422, "Choose a public, unrestricted recording.")
    if not 0 < (info.get("duration") or 0) <= limit:
        raise HTTPException(
            422,
            "Choose a video of one hour or less."
            if limit == 3600
            else "This lesson exceeds 65 minutes.",
        )
    return info


def trusted(url, domain):
    try:
        parsed = httpx.URL(url)
        return (
            parsed.scheme == "https"
            and not parsed.userinfo
            and parsed.port in (None, 443)
            and (parsed.host == domain or parsed.host.endswith("." + domain))
        )
    except (ValueError, httpx.InvalidURL):
        return False


def media_bytes(track):
    return track.get("filesize") or track.get("filesize_approx") or 0


def tracks(info):
    # Preserve the original English soundtrack. Prefer a separate silent
    # picture for the browser so the audio decoder only has to open the audio.
    options = [
        f
        for f in info["formats"]
        if f.get("protocol") == "https"
        and trusted(f.get("url", ""), "googlevideo.com")
        and not f.get("has_drm")
        and media_bytes(f) <= MAX_BYTES
    ]
    sounds = [
        f
        for f in options
        if f.get("ext") == "m4a"
        and str(f.get("acodec")).startswith("mp4a")
        and f.get("vcodec") == "none"
        and (f.get("language") or "en").startswith("en")
    ]
    pictures = [
        f
        for f in options
        if f.get("ext") == "mp4"
        and str(f.get("vcodec")).startswith("avc")
        and 0 < (f.get("height") or 0) <= DEFAULT_HEIGHT
    ]
    sounds.sort(
        key=lambda f: (not f["format_id"].endswith("-drc"), f.get("abr") or 0),
        reverse=True,
    )
    # Try the best resolution first. At the same resolution, prefer a
    # separate soundtrack. Both tracks must fit the shared transfer limit.
    pictures.sort(key=lambda f: (f["height"], f.get("acodec") == "none"), reverse=True)
    for f in pictures:
        if f.get("acodec") == "none":
            for sound in sounds:
                if media_bytes(sound) + media_bytes(f) <= MAX_BYTES:
                    return [("audio", sound), ("video", f)]
        elif str(f.get("acodec")).startswith("mp4a") and (
            f.get("language") or "en"
        ).startswith("en"):
            return [("video", f)]
    raise HTTPException(
        422, "No compatible English video. Try a local MP4 or audio file."
    )


def caption_tracks(info):
    language = info.get("language") or "en"
    for key, source in (
        ("subtitles", "English captions"),
        ("automatic_captions", "Auto-generated English captions"),
    ):
        available = info.get(key) or {}
        for lang in sorted(
            available, key=lambda code: (code != "en-orig", code != "en", code)
        ):
            if lang != "en" and not lang.startswith("en-"):
                continue
            if key == "automatic_captions" and not language.startswith("en"):
                continue
            for item in available[lang]:
                url = item.get("url", "")
                if (
                    item.get("ext") == "json3"
                    and trusted(url, "youtube.com")
                    and "tlang" not in parse_qs(urlsplit(url).query)
                ):
                    yield source, url
                    break


def caption_words(document, duration):
    """Read JSON3 word onsets. A rolling caption can remain visible across
    several more words, so its display duration is not its spoken length."""
    points = []
    for event in document.get("events", []):
        base = event.get("tStartMs", 0) / 1000
        stop = base + event.get("dDurationMs", 0) / 1000
        segments = []
        for seg in event.get("segs", []):
            text = html.unescape(seg.get("utf8", ""))
            text = re.sub(r"<[^>]*>|\[[^]]{1,60}\]|>>|[♪♫]", " ", text).split()
            if text:
                at = base + seg.get("tOffsetMs", 0) / 1000
                if segments and segments[-1][0] == at:
                    segments[-1][1].extend(text)
                else:
                    segments.append((at, text))
        for i, (at, tokens) in enumerate(segments):
            until = segments[i + 1][0] if i + 1 < len(segments) else stop
            if not (math.isfinite(at) and 0 <= at < duration and math.isfinite(until)):
                continue
            # Manually authored captions often give a single time for a phrase.
            # Apportion it across the words without inventing extra lines.
            span = max(0, until - at)
            size = sum(len(word) + 1 for word in tokens)
            for token in tokens:
                end = at + span * (len(token) + 1) / size
                points.append((at, end, token))
                at = end
    points.sort(key=lambda w: w[0])
    result = []
    for i, (at, display_end, text) in enumerate(points):
        next_at = points[i + 1][0] if i + 1 < len(points) else duration
        end = min(next_at, display_end if display_end > at else next_at, at + 0.85)
        if at < end:
            result.append({"text": text, "start": round(at, 3), "end": round(end, 3)})
    return result


def subtitles(client, info):
    for source, url in caption_tracks(info):
        try:
            with client.stream("GET", url) as r:
                r.raise_for_status()
                data = bytearray()
                for block in r.iter_bytes():
                    if len(data) + len(block) > MAX_CAPTIONS:
                        raise ValueError("Caption file too large")
                    data.extend(block)
            words = caption_words(json.loads(data), info["duration"] + 1)
            if words and any(re.search("[a-zA-Z]", w["text"]) for w in words):
                return source, words
        except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError):
            continue
    return "Whisper", []


def chapters(info):
    result = []
    for chapter in (info.get("chapters") or [])[:250]:
        if not isinstance(chapter, dict):
            continue
        at, title = chapter.get("start_time"), chapter.get("title")
        if (
            isinstance(title, str)
            and title.strip()
            and isinstance(at, (int, float))
            and 0 <= at < info["duration"]
            and (not result or at > result[-1]["start"])
        ):
            result.append({"start": at, "title": title.strip()[:160]})
    return result


def load(video: Video, *, daily=False):
    if not available():
        raise HTTPException(503, "YouTube import needs yt-dlp on the host.")
    try:
        info = metadata(video.id, DAILY_SECONDS) if daily else metadata(video.id)
        streams = tracks(info)
        with httpx.Client(timeout=15, follow_redirects=False) as client:
            source, words = subtitles(client, info)
    except (
        OSError,
        subprocess.SubprocessError,
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
    ):
        raise HTTPException(
            422,
            "Couldn’t open this YouTube video. Check the link or import a local file.",
        ) from None
    summary = json.dumps(
        {
            "title": info["title"].strip()[:80],
            "source": source,
            "words": words,
            **({"chapters": chapters(info)} if daily else {}),
        }
    )
    boundary = secrets.token_hex(24)

    async def parts():
        # A single response avoids storing media or exposing signed media URLs.
        try:
            async with httpx.AsyncClient(timeout=30, follow_redirects=False) as client:
                remaining = MAX_BYTES
                for name, track in streams:
                    headers = {
                        "User-Agent": track.get("http_headers", {}).get(
                            "User-Agent", ""
                        )
                    }
                    yield (
                        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{name}.mp4"\r\nContent-Type: {name}/mp4\r\n\r\n'
                    ).encode()
                    # Check the total length before relaying the first block.
                    # Validate every range so a truncated track cannot be saved.
                    url = track["url"]
                    redirects = 0
                    offset = 0
                    total = None
                    while total is None or offset < total:
                        end = min(offset + 4 * 1024 * 1024, total or MAX_BYTES) - 1
                        headers["Range"] = f"bytes={offset}-{end}"
                        async with client.stream("GET", url, headers=headers) as res:
                            # YouTube can move a long transfer to another media host.
                            # Validate each hop and repeat only the outstanding range.
                            if res.is_redirect:
                                if redirects >= 3 or res.next_request is None:
                                    return
                                url = str(res.next_request.url)
                                if not trusted(url, "googlevideo.com"):
                                    return
                                redirects += 1
                                continue
                            res.raise_for_status()
                            size = int(res.headers.get("content-length", 0))
                            if res.status_code == 200 and offset == 0:
                                total = size
                            else:
                                expected = f"bytes {offset}-{offset + size - 1}/"
                                value = res.headers.get("content-range", "")
                                if res.status_code != 206 or not value.startswith(
                                    expected
                                ):
                                    return
                                length = int(value[len(expected) :])
                                if (
                                    total and length != total
                                ) or size + offset > length:
                                    return
                                total = length
                            if size <= 0 or total - offset > remaining:
                                return
                            count = 0
                            async for chunk in res.aiter_bytes(65536):
                                count += len(chunk)
                                if count > size:
                                    return
                                yield chunk
                            if count != size:
                                return
                            offset += size
                            remaining -= size
                    yield b"\r\n"
            yield (
                f'--{boundary}\r\nContent-Disposition: form-data; name="transcript"\r\n\r\n{summary}\r\n--{boundary}--\r\n'
            ).encode()
        except (httpx.HTTPError, ValueError):
            # Missing final boundary makes the browser discard incomplete media.
            return

    estimate = sum(media_bytes(track) for _, track in streams)
    return StreamingResponse(
        parts(),
        media_type=f"multipart/form-data; boundary={boundary}",
        headers={"X-Media-Bytes": str(int(estimate))},
    )
