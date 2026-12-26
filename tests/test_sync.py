import asyncio
from types import SimpleNamespace

import httpx
from fastapi import FastAPI

from coach.server import create_app
from coach.sync import Store

OWNER = "demo@example.test"
ORIGIN = "https://demo.test.ts.net:8443"
AUTH = {"Tailscale-User-Login": OWNER, "Origin": ORIGIN}
PATH = "/api/sync"


def library():
    return {
        "practice": {
            "active": "lecture",
            "sessions": [
                {"id": "lecture", "index": 0, "history": []},
                {"id": "paper", "index": 0, "history": []},
            ],
        },
        "counts": None,
    }


def client(app: FastAPI, peer="127.0.0.1", headers=AUTH):
    # The proxy preserves the original Host but connects on loopback.
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=(peer, 12345)),
        base_url="http://127.0.0.1:8765",
        headers={"host": ORIGIN.split("//")[1], **headers},
    )


def setup(tmp_path, monkeypatch):
    monkeypatch.setenv("COACH_HOSTS", "demo.test.ts.net")
    p = SimpleNamespace(
        voice=SimpleNamespace(voices=[]),
        default_voice="test",
        speed=1,
        pronunciation=None,
        pronunciation_unavailable=False,
        transcription=None,
    )
    app = create_app(p)
    app.state.sync = Store(tmp_path, OWNER, ORIGIN)
    return app


def test_sync_scope(tmp_path, monkeypatch):
    app = setup(tmp_path, monkeypatch)

    async def check():
        async with app.router.lifespan_context(app):
            for peer, headers in [
                ("100.75.0.3", {**AUTH, "X-Forwarded-For": "127.0.0.1"}),
                ("127.0.0.1", {}),
                ("127.0.0.1", {"Tailscale-User-Login": "other@example.test"}),
                ("127.0.0.1", {**AUTH, "Sec-Fetch-Site": "cross-site"}),
                (
                    "127.0.0.1",
                    {
                        **AUTH,
                        "host": "127.0.0.1:8765",
                        "Origin": "http://127.0.0.1:8765",
                    },
                ),
            ]:
                async with client(app, peer, headers) as c:
                    assert "sync" not in (await c.get("/api/settings")).json()
                    assert (await c.get(PATH)).status_code == 403
                    assert (await c.get(PATH + "/files/report-test")).status_code == 403
                    assert (await c.post(PATH, json={})).status_code == 403
                    assert (
                        await c.put(
                            PATH + "/files/pair-test?offset=0&size=1", content=b"x"
                        )
                    ).status_code == 403
            async with client(app) as c:
                assert (await c.get("/api/settings")).json()[
                    "sync"
                ] == app.state.sync.account
                for origin in [
                    "null",
                    "https://another.test",
                    "http://demo.test.ts.net:8443",
                ]:
                    assert (
                        await c.post(PATH, json={}, headers={"origin": origin})
                    ).status_code == 403
                assert (await c.get(PATH)).json() == {"version": 0, "data": None}
                app.state.sync = None
                assert (await c.get(PATH)).status_code == 403

    asyncio.run(check())


def test_revision_upload_resume_range_and_deletion(tmp_path, monkeypatch):
    app = setup(tmp_path, monkeypatch)
    data = library()
    data["practice"]["sessions"].append(
        {
            "id": "original-123",
            "index": 0,
            "history": [[0, {"archiveId": "456"}]],
            "original": {"video": True},
        }
    )
    keys = {
        "report-456",
        "pair-456",
        "words-original-123",
        "pcm-original-123",
        "video-original-123",
    }
    body = {"version": 0, "data": data}

    async def check():
        async with client(app) as c:

            async def upload(key, offset, block, size=6):
                return await c.put(
                    f"{PATH}/files/{key}?offset={offset}&size={size}",
                    content=block,
                    headers={"content-type": "application/octet-stream"},
                )

            assert (
                await c.post(PATH, json={"version": 0, "data": {}})
            ).status_code == 422
            assert (await c.post(PATH, json=body)).json()["missing"] == dict.fromkeys(
                keys, 0
            )
            assert (await upload("bad", 0, b"a")).status_code == 422
            assert (
                await upload("video-original-123", 0, b"a", 513 * 1024**2)
            ).status_code == 422
            for key in keys:
                assert (await upload(key, 0, b"abc")).json() == {"offset": 3}
                assert (await upload(key, 1, b"b")).status_code == 409
            assert (await c.post(PATH, json=body)).json()["missing"] == dict.fromkeys(
                keys, 3
            )
            assert (await c.get(PATH)).json()["version"] == 0
            for key in keys:
                assert (await upload(key, 3, b"def")).json() == {"offset": 6}
            file = PATH + "/files/video-original-123"
            assert (await c.get(file)).status_code == 404
            assert (await c.post(PATH, json=body)).json() == {"version": 1}
            assert (await c.post(PATH, json=body)).status_code == 409
            assert (await c.get(PATH + "?since=1")).status_code == 204
            app.state.sync = Store(tmp_path, OWNER, ORIGIN)
            assert (await c.get(PATH)).json() == {"version": 1, "data": data}
            r = await c.get(file, headers={"Range": "bytes=1-3"})
            assert r.status_code == 206 and r.content == b"bcd"
            assert (
                r.headers["content-type"] == "video/mp4"
                and r.headers["cache-control"] == "no-store"
            )
            assert (
                await c.post(PATH, json={"version": 1, "data": library()})
            ).json() == {"version": 2}
            assert (await c.get(file)).status_code == 404
            assert all(not (app.state.sync.root / name).exists() for name in keys)

    asyncio.run(check())


def test_preserve_lesson_volumes_when_another_client_saves_progress(tmp_path):
    store = Store(tmp_path, OWNER, ORIGIN)
    data = library()
    settings = {
        "opened": 1,
        "speed": 1,
        "showWords": True,
        "takeVolume": 300,
        "takeVolumeRevision": 2,
        "videoVolume": 400,
        "videoVolumeRevision": 1,
    }
    lesson = {
        "id": "original-lesson",
        "original": {"course": {"exercises": []}, "video": False},
        "index": 0,
        "history": [],
        "daily": settings,
    }
    data["practice"]["sessions"].append(lesson)
    for prefix in ["pcm", "words"]:
        store.append(prefix + "-original-lesson", 1, 0, b"x")
    assert store.commit(0, data) == {"version": 1}

    # The older client saves a new sentence, then recreates the preferences
    # with both controls at their defaults.
    del lesson["daily"]
    lesson["index"] = 1
    assert store.commit(1, data) == {
        "version": 2,
        "restored": {lesson["id"]: settings},
    }
    row = store.read(1)["data"]["practice"]["sessions"][-1]
    assert row["index"] == 1 and row["daily"] == settings
    lesson["daily"] = {"opened": 5, "takeVolume": 100, "videoVolume": 100}
    store.commit(2, data)
    row = store.read(2)["data"]["practice"]["sessions"][-1]
    assert row["daily"] == {**settings, "opened": 5}

    # A deliberate reset of one control wins independently of a stale
    # value for the other control in the same update.
    lesson["daily"] = {
        **settings,
        "opened": 6,
        "takeVolume": 125,
        "takeVolumeRevision": 1,
        "videoVolume": 100,
        "videoVolumeRevision": 2,
    }
    store.commit(3, data)
    row = store.read(3)["data"]["practice"]["sessions"][-1]
    assert row["daily"] == {
        **settings,
        "opened": 6,
        "videoVolume": 100,
        "videoVolumeRevision": 2,
    }
    assert store.commit(4, library()) == {"version": 5}
    assert store.read(4)["data"] == library()
