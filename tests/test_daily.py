"""Daily course metadata stays separate from the single-video importer."""

import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from coach import youtube


def test_daily_index_has_only_public_lesson_metadata(monkeypatch):
    def run(args, **kwargs):
        assert (
            args[-1]
            == "https://www.youtube.com/playlist?list=" + youtube.DAILY_PLAYLIST
        )
        assert "--flat-playlist" in args and "--skip-download" in args
        assert "--ignore-config" in args and "--no-plugin-dirs" in args
        entries = [
            {"id": "abc123_DEF-", "duration": 120, "title": " Test ", "url": "private"},
            {"id": "bad?url", "duration": 55, "title": "Bad"},
            {"id": "abc123_DEF2", "title": "Unavailable"},
            {"id": "abc123_DEF3", "duration": 0, "title": "Live"},
        ]
        return SimpleNamespace(stdout=json.dumps({"entries": entries}))

    monkeypatch.setattr(youtube.subprocess, "run", run)
    assert youtube.playlist() == [
        {"id": "abc123_DEF-", "duration": 120, "title": "Test"}
    ]


def test_daily_only_accepts_the_long_lesson_and_trims_chapters(monkeypatch):
    entry = {
        "id": "abc123_DEF-",
        "duration": 3790,
        "availability": "public",
        "chapters": [
            {"title": " Intro ", "start_time": 0, "extra": 1},
            {"title": "Repeated", "start_time": 0},
            {"title": "Exercise", "start_time": 12},
            {"title": "Beyond", "start_time": 3900},
            None,
        ],
    }

    def run(args, **kwargs):
        assert "--no-playlist" in args and args[-1].endswith(entry["id"])
        if "-f" in args:
            assert (
                "height<=720" in args[args.index("-f") + 1]
                and "--check-formats" in args
            )
        return SimpleNamespace(stdout=json.dumps(entry))

    monkeypatch.setattr(youtube.subprocess, "run", run)
    with pytest.raises(HTTPException):
        youtube.metadata(entry["id"])
    info = youtube.metadata(entry["id"], youtube.DAILY_SECONDS)
    assert youtube.chapters(info) == [
        {"start": 0, "title": "Intro"},
        {"start": 12, "title": "Exercise"},
    ]
    for field, value in (
        ("duration", 3901),
        ("availability", "private"),
        ("is_live", True),
        ("age_limit", 18),
    ):
        with monkeypatch.context() as patch:
            patch.setitem(entry, field, value)
            with pytest.raises(HTTPException):
                youtube.metadata(entry["id"], youtube.DAILY_SECONDS)
