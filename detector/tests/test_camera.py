"""The loop with a pretend model and a pretend database: no camera needed."""

from datetime import UTC, datetime

import numpy as np
import psycopg
import pytest

from fenceline.camera import Camera, shows_something
from fenceline.store import Alert, Store
from fenceline.tracker import Detection

FRAME = np.zeros((54, 96, 3), dtype=np.uint8)
ZONE = [(0.5, 0.0), (1.0, 0.0), (1.0, 1.0), (0.5, 1.0)]  # the right half


def test_walking_into_the_zone_queues_one_alert():
    places = iter([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8])
    camera = Camera(
        "clip.mp4",
        lambda _: [Detection(((x := next(places)), 0.2, x + 0.2, 0.9), "person", 0.9)],
        Store("", "warehouse"),
    )
    camera.zone = ZONE
    for _ in range(8):
        camera.process(FRAME)
    assert len(camera.store.waiting) == 1
    alert = camera.store.waiting[0]
    assert alert.zone == ZONE
    assert alert.snapshot.startswith(b"\xff\xd8")  # a real JPEG


def test_an_alert_waits_when_the_database_is_away(monkeypatch):
    def refuse(*_, **__):
        raise psycopg.OperationalError("away")

    monkeypatch.setattr(psycopg, "connect", refuse)
    store = Store("", "warehouse")
    store.waiting.append(Alert("warehouse", "person", 0.9, (0, 0, 1, 1), ZONE, b"x"))
    assert store.sync() is None
    assert not store.ok
    assert len(store.waiting) == 1


def test_a_late_save_keeps_the_time_the_person_was_seen(monkeypatch):
    saved = []

    class Pretend:
        closed = False

        def execute(self, query, values):
            saved.append(values)
            return self

        def fetchone(self):
            return [ZONE]

        def fetchall(self):
            return []

    monkeypatch.setattr(psycopg, "connect", lambda *_, **__: Pretend())
    store = Store("", "warehouse")
    seen = datetime(2026, 1, 1, tzinfo=UTC)
    store.waiting.append(Alert("warehouse", "person", 0.9, (0, 0, 1, 1), ZONE, b"x", seen))
    assert store.sync() == ZONE
    assert store.waiting == []
    assert saved[0][-1] == seen


@pytest.mark.parametrize(
    ("source", "live"), [("assets/a.mp4", False), ("rtsp://10.0.0.2/stream", True), ("webcam:0", True)]
)
def test_knows_a_recording_from_a_real_camera(source, live):
    assert Camera(source, lambda _: [], Store("", "warehouse")).is_live is live


def test_a_covered_lens_does_not_count_as_seeing():
    assert not shows_something(FRAME)  # all black
    assert not shows_something(np.full((54, 96, 3), 200, dtype=np.uint8))  # a hand or a bag over it
    street = FRAME.copy()
    street[:, 48:] = 60  # a dim room still has shapes
    assert shows_something(street)


def test_an_alert_is_saved_at_once_when_the_camera_is_cut(monkeypatch):
    camera = Camera("rtsp://10.0.0.2/stream", lambda _: [], Store("", "warehouse"))
    calls = []
    monkeypatch.setattr(camera, "_play_once", lambda: camera.store.waiting.append("the robber"))
    monkeypatch.setattr(camera.store, "sync", lambda can_see: calls.append((list(camera.store.waiting), can_see)))
    monkeypatch.setattr("fenceline.camera.time.sleep", lambda _: camera.stop())
    camera._run()
    assert calls == [(["the robber"], False)]  # saved, and it does not claim the camera is fine


def test_a_recording_can_start_again_halfway(monkeypatch):
    camera = Camera("clip.mp4", lambda _: [], Store("", "warehouse"))
    plays = []

    def play():
        plays.append(camera._replay.is_set())
        camera.replay() if len(plays) == 1 else camera.stop()

    monkeypatch.setattr(camera, "_play_once", play)
    camera._run()
    assert plays == [False, False]  # it played twice, and the second time didn't stop itself at once


def test_a_resting_recording_leaves_the_database_alone(monkeypatch):
    opened = []
    monkeypatch.setattr(psycopg, "connect", lambda *_, **__: opened.append(1) or (_ for _ in ()).throw(psycopg.OperationalError("away")))
    camera = Camera("clip.mp4", lambda _: [], Store("", "warehouse"), rests=True)
    camera.sync()
    assert not opened
    camera.viewers = 1
    camera.sync()
    assert opened


def test_a_resting_recording_still_saves_a_waiting_alert(monkeypatch):
    opened = []
    monkeypatch.setattr(psycopg, "connect", lambda *_, **__: opened.append(1) or (_ for _ in ()).throw(psycopg.OperationalError("away")))
    camera = Camera("clip.mp4", lambda _: [], Store("", "warehouse"), rests=True)
    camera.store.waiting.append(Alert("warehouse", "person", 0.9, (0, 0, 1, 1), ZONE, b"x"))
    camera.sync()
    assert opened
