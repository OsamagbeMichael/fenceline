"""Asleep, awake, gone and back, with pictures made of plain rectangles."""

from datetime import UTC, datetime, timedelta

import numpy as np

from fenceline.places import PlaceWatcher, small_grey

START = datetime(2026, 1, 1, tzinfo=UTC)
POST = [(0.2, 0.5), (0.8, 0.5), (0.8, 1.0), (0.2, 1.0)]
BOX = (0.4, 0.2, 0.6, 0.9)
noise = np.random.default_rng(1)


def picture(arm: float = 0.0, light: int = 0):
    frame = np.full((270, 480, 3), 60 + light, dtype=np.int16)
    frame[60:240, 200:280] = 130 + light
    frame[90:130, int(200 + 40 * arm) : int(240 + 40 * arm)] = 200 + light  # an arm
    return small_grey(np.clip(frame + noise.normal(0, 5, frame.shape), 0, 255).astype(np.uint8))


def run(watcher, seconds, at=0, box=BOX, **how):
    for s in range(at, at + seconds):
        watcher.look([box] if box else [], picture(**how), START + timedelta(seconds=s))
    return at + seconds


def test_a_sleeping_guard_has_not_moved_since_the_start():
    post = PlaceWatcher(1, "post", POST)
    run(post, 60)
    assert post.visits[0].moved == START
    assert post.visits[0].end == START + timedelta(seconds=59)


def test_an_arm_counts_as_moving_and_a_light_does_not():
    post = PlaceWatcher(1, "post", POST)
    now = run(post, 10)
    now = run(post, 10, now, light=40)
    assert post.visits[0].moved == START
    run(post, 5, now, arm=1.0, light=40)
    assert post.visits[0].moved == START + timedelta(seconds=20)


def test_losing_sight_of_a_sleeping_guard_does_not_wake_them():
    post = PlaceWatcher(1, "post", POST)
    now = run(post, 30)
    now = run(post, 30, now, box=None)
    run(post, 10, now)
    assert len(post.visits) == 2
    assert post.visits[1].moved == START


def test_the_camera_looking_is_kept_apart_from_somebody_being_there():
    post = PlaceWatcher(1, "post", POST)
    run(post, 40, box=None)
    assert post.visits == []
    assert len(post.looks) == 1
    run(post, 5, 100, box=None)
    assert len(post.looks) == 2  # a minute blind is a gap, not one long look


def test_a_seated_guard_counts_at_a_post_and_only_feet_count_on_patrol():
    seated = (0.4, 0.4, 0.6, 1.0)
    strip = [(0.2, 0.6), (0.8, 0.6), (0.8, 0.8), (0.2, 0.8)]  # the middle of the body is in it, the feet are not
    post, stop = PlaceWatcher(1, "post", strip), PlaceWatcher(2, "stop", strip)
    run(post, 3, box=seated)
    run(stop, 3, box=seated)
    assert post.visits
    assert not stop.visits
