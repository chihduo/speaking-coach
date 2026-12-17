import asyncio
import json
from itertools import pairwise
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from coach import youtube

VIDEO_ID = "Ab3-cd_Ef01"


def test_public_single_video_only(monkeypatch):
    for value in (
        "watch?v=" + VIDEO_ID,
        VIDEO_ID + "&list=other",
        "https://example.org",
        "-",
    ):
        with pytest.raises(ValidationError):
            youtube.Video(id=value)
    info = {"id": VIDEO_ID, "duration": 123, "availability": "public", "age_limit": 0}

    def options(args, **kwargs):
        assert "--ignore-config" in args and "--no-playlist" in args
        assert args[-1] == "https://www.youtube.com/watch?v=" + VIDEO_ID
        return SimpleNamespace(stdout=json.dumps(info))

    monkeypatch.setattr(youtube.subprocess, "run", options)
    assert youtube.metadata(VIDEO_ID) == info
    for key, value in (
        ("duration", 3700),
        ("availability", "private"),
        ("is_live", True),
        ("age_limit", 18),
    ):
        with monkeypatch.context() as patch:
            patch.setitem(info, key, value)
            with pytest.raises(HTTPException):
                youtube.metadata(VIDEO_ID)


def test_rolling_captions_keep_repeated_words_and_omit_display_events():
    events = [
        {"id": 1, "tStartMs": 0, "dDurationMs": 6000},
        {
            "tStartMs": 500,
            "dDurationMs": 3900,
            "segs": [{"utf8": "Very"}, {"utf8": " very", "tOffsetMs": 420}],
        },
        {"tStartMs": 1000, "aAppend": 1, "segs": [{"utf8": "\n"}]},
        {"tStartMs": 1210, "dDurationMs": 940, "segs": [{"utf8": "good."}]},
        {"tStartMs": 2950, "dDurationMs": 520, "segs": [{"utf8": "[Music]"}]},
        {"tStartMs": 3500, "dDurationMs": 1400, "segs": [{"utf8": "We&apos;re done!"}]},
    ]
    words = youtube.caption_words({"events": events}, 5)
    assert [w["text"] for w in words] == ["Very", "very", "good.", "We're", "done!"]
    assert [w["start"] for w in words[:3]] == [0.5, 0.92, 1.21]
    assert all(a["end"] <= b["start"] for a, b in pairwise(words))
    assert words[-1]["end"] == 4.9


def test_caption_preference_fallback_and_source_restrictions():
    def entry(path):
        return [{"url": "https://www.youtube.com/" + path, "ext": "json3"}]

    info = {
        "duration": 10,
        "subtitles": {"en-GB": entry("editor")},
        "automatic_captions": {
            "en": entry("translated?tlang=en"),
            "en-orig": entry("auto"),
        },
    }
    assert [label for label, _ in youtube.caption_tracks(info)] == [
        "English captions",
        "Auto-generated English captions",
    ]

    def fetch(request):
        if request.url.path == "/editor":
            return httpx.Response(200, text="")
        return httpx.Response(
            200,
            json={
                "events": [
                    {"tStartMs": 0, "dDurationMs": 1200, "segs": [{"utf8": "Test."}]}
                ]
            },
        )

    with httpx.Client(transport=httpx.MockTransport(fetch)) as client:
        source, words = youtube.subtitles(client, info)
        assert (
            source == "Auto-generated English captions" and words[0]["text"] == "Test."
        )
        assert youtube.subtitles(client, {"duration": 10}) == ("Whisper", [])
    for bad in (
        "https://googlevideo.com.example.org/x",
        "https://localhost/x",
        "http://r.googlevideo.com/media",
        "https://user@googlevideo.com/media",
    ):
        assert not youtube.trusted(bad, "googlevideo.com")


def test_youtube_prefers_720p_and_falls_back_within_the_total_size_limit():
    base = {"protocol": "https", "url": "https://media.googlevideo.com/video"}
    audio = dict(
        base, ext="m4a", vcodec="none", acodec="mp4a", format_id="140", filesize=10
    )
    hd = dict(base, ext="mp4", vcodec="avc1", acodec="none", height=720, filesize=50)
    sd = dict(hd, height=480, filesize=30)
    low = dict(hd, height=360, filesize=20)
    full_hd = dict(hd, height=1080)
    combined = dict(hd, acodec="mp4a")

    def select(*formats):
        return youtube.tracks({"formats": formats})

    assert select(sd, combined, audio, hd, full_hd, low) == [
        ("audio", audio),
        ("video", hd),
    ]
    assert select(audio, low, full_hd, sd) == [("audio", audio), ("video", sd)]
    large = dict(hd, filesize=None, filesize_approx=youtube.MAX_BYTES - 5)
    assert select(audio, large, sd) == [("audio", audio), ("video", sd)]
    assert select(hd, combined, dict(low, acodec="mp4a")) == [("video", combined)]


@pytest.mark.parametrize(
    "redirect, expected_requests, complete",
    [
        ("https://other.googlevideo.com/moved", 3, True),
        ("https://googlevideo.com.example.org/moved", 2, False),
        ("http://other.googlevideo.com/moved", 2, False),
        ("https://media.googlevideo.com/loop", 5, False),
    ],
)
def test_stream_follows_only_bounded_media_redirects(
    monkeypatch, redirect, expected_requests, complete
):
    url = "https://media.googlevideo.com/path?private_token=omitted"
    info = {
        "title": "Test",
        "duration": 5,
        "formats": [
            {
                "url": url,
                "protocol": "https",
                "vcodec": "avc1",
                "acodec": "mp4a",
                "height": 360,
                "ext": "mp4",
                "filesize": 5,
            }
        ],
    }
    monkeypatch.setattr(youtube, "available", lambda: True)
    monkeypatch.setattr(youtube, "metadata", lambda _: info)
    original = httpx.AsyncClient

    requests = []

    def get(request):
        requests.append(str(request.url))
        if len(requests) == 1:
            assert request.headers["range"].startswith("bytes=0-")
            return httpx.Response(
                206, content=b"ab", headers={"content-range": "bytes 0-1/5"}
            )
        assert request.headers["range"] == "bytes=2-4"
        if request.url.path != "/moved":
            return httpx.Response(302, headers={"location": redirect})
        return httpx.Response(
            206, content=b"cde", headers={"content-range": "bytes 2-4/5"}
        )

    monkeypatch.setattr(
        youtube.httpx,
        "AsyncClient",
        lambda **kw: original(transport=httpx.MockTransport(get), **kw),
    )
    response = youtube.load(youtube.Video(id=VIDEO_ID))

    async def read():
        return b"".join([block async for block in response.body_iterator])

    body = asyncio.run(read())
    assert requests == [url, url] + [redirect] * (expected_requests - 2)
    assert (b"abcde" in body) == complete
    assert (b"Whisper" in body) == complete
    assert b"private_token" not in body
    assert response.headers["x-media-bytes"] == "5"
