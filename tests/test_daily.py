"""Daily course metadata stays separate from the single-video importer."""

import json
import re
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from coach import youtube


def test_daily_index_has_only_public_lesson_metadata(monkeypatch):
    def run(args, **kwargs):
        assert (
            args[-1]
            == "https://www.youtube.com/playlist?list=PL22PlEs4C28OQqfekW9KaLA454EI54JUZ"
        )
        assert "--flat-playlist" in args and "--skip-download" in args
        assert "--ignore-config" in args and "--no-plugin-dirs" in args
        entries = [
            {"id": "abc123_DEF-", "duration": 120, "title": " Test ", "url": "private"},
            {"id": "bad?url", "duration": 55, "title": "Bad"},
            {"id": "abc123_DEF2", "title": "Unavailable"},
            {"id": "abc123_DEF3", "duration": 0, "title": "Live"},
            None,
        ]
        return SimpleNamespace(stdout=json.dumps({"entries": entries}))

    monkeypatch.setattr(youtube.subprocess, "run", run)
    assert youtube.playlist() == [
        {"id": "abc123_DEF-", "duration": 120, "title": "Test"}
    ]


@pytest.mark.parametrize(
    "module", ["studio", "favorites", "https://example.org", "unknown"]
)
def test_only_configured_courses_can_be_refreshed(module, monkeypatch):
    monkeypatch.setattr(youtube.subprocess, "run", lambda *a, **kw: pytest.fail())
    with pytest.raises(HTTPException) as exc:
        youtube.playlist(module)
    assert exc.value.status_code == 404


def test_playlist_registry(monkeypatch):
    ids = set()
    for mode in youtube.MODES:
        key = mode["id"]
        assert key not in ids and key not in {"home", "youtube"}
        ids.add(key)
        assert re.fullmatch(r"[a-z][a-z0-9-]*", key)
        assert mode["title"] and mode["description"]
        assert mode["kind"] in {"studio", "favorites", "playlist"}
        assert mode["cover"] in {
            "studio",
            "conversation",
            "favorites",
            "classroom",
            "podcast",
        }
        if mode["kind"] != "playlist":
            continue
        assert mode["publisher"]
        ids_in_order = [source["id"] for source in mode["playlists"]]
        assert ids_in_order and len(ids_in_order) == len(set(ids_in_order))
        for source in mode["playlists"]:
            assert re.fullmatch(r"[A-Za-z0-9_-]+", source["id"])
            assert source["title"]
        assert mode["strategy"] in {"demonstrations", "shadowing", "sentences"}
        if not mode.get("enabled", True):
            with pytest.raises(HTTPException) as exc:
                youtube.playlist(key)
            assert exc.value.status_code == 404
            continue
        calls = []

        def run(args, calls=calls, **kwargs):
            calls.append(args[-1].split("list=")[-1])
            entry = {"id": "123456789AB", "duration": 321, "title": "Example"}
            return SimpleNamespace(stdout=json.dumps({"entries": [entry]}))

        monkeypatch.setattr(youtube.subprocess, "run", run)
        assert youtube.playlist(key)[0]["title"] == "Example"
        assert calls == ids_in_order


def test_podcasts_merge_in_source_order_without_duplicate_videos(monkeypatch):
    def run(args, **kwargs):
        first = args[-1].endswith("PLbBGtioDdd3U")
        names = ["a", "b"] if first else ["b", "c"]
        entries = [
            {"id": name * 11, "duration": 100, "title": name if first else name.upper()}
            for name in names
        ]
        return SimpleNamespace(stdout=json.dumps({"entries": entries}))

    monkeypatch.setattr(youtube.subprocess, "run", run)
    assert [e["title"] for e in youtube.playlist("podcasts")] == ["a", "b", "C"]


def test_failed_refresh_cannot_replace_complete_podcast_list(monkeypatch):
    def run(args, **kwargs):
        if args[-1].endswith("PLUAaYG4y3cyw"):
            raise OSError()
        return SimpleNamespace(
            stdout='{"entries":[{"id":"123456789AB","duration":100,"title":"A"}]}'
        )

    monkeypatch.setattr(youtube.subprocess, "run", run)
    with pytest.raises(HTTPException) as exc:
        youtube.playlist("podcasts")
    assert exc.value.status_code == 502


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
