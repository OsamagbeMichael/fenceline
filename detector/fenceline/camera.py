"""The main loop: read a picture, find people, apply the rule, publish the result.

Runs in its own thread, so a slow model never blocks the web server.
"""

import json
import os
import struct
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime

import cv2

from .places import small_grey
from .store import Alert, Store
from .tracker import Detection, Tracker
from .zone import ZoneWatcher, feet, inside

BLANK = 4  # how much the shades must differ, out of 255, before we say the camera can see
FPS = 15  # the most pictures we look at each second; a slow computer looks at fewer

# Ask network cameras for TCP: over Wi-Fi, UDP loses packets and the picture smears.
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")


def pack(header: dict, jpeg: bytes) -> bytes:
    """One message = 4 bytes of length, then JSON, then the picture.

    Sending the boxes with their own picture means they can never drift apart on screen.
    """
    text = json.dumps(header).encode()
    return struct.pack(">I", len(text)) + text + jpeg


def shows_something(frame) -> bool:
    """A covered lens still sends pictures, all one shade. That is as blind as a cut cable."""
    return float(cv2.cvtColor(cv2.resize(frame, (64, 36), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).std()) > BLANK


class Camera:
    def __init__(self, source: str, detect: Callable[..., list[Detection]], store: Store, fps: int = FPS, once: bool = False, rests: bool = False):
        self.source = source
        self.fps = fps
        self.once = once  # an exercise needs one alert, not one for every step over the line
        self.rests = rests  # let go of the database while nobody watches, so a free host can sleep
        self.raised = 0
        self.is_live = "://" in source or source.startswith("webcam:")
        self.detect = detect
        self.store = store
        self.tracker = Tracker()
        self.watcher = ZoneWatcher()
        self.zone: list[tuple[float, float]] = []
        self.viewers = 0
        self.ended = False
        self.connected = False
        self.sees = False
        self.latest: tuple[int, bytes] = (0, b"")  # replaced whole, so readers never see half of one
        self.speed = 0.0
        self._replay = threading.Event()
        self._stop = threading.Event()
        self._last_sync = 0.0

    def start(self) -> None:
        threading.Thread(target=self._run, daemon=True).start()

    def stop(self) -> None:
        self._stop.set()
        self._replay.set()

    def replay(self) -> None:
        """Play a recording from the beginning, whether it has ended or not."""
        if not self.is_live:
            self._replay.set()

    def _run(self) -> None:
        while not self._stop.is_set():
            self._play_once()
            if self._stop.is_set():
                return
            if self.is_live:
                print(f"{self.store.camera_id}: connection lost, trying again in 3 seconds", flush=True)
                # Whoever cut the cable may be in the last picture, so save that alert now.
                self.sync()
                time.sleep(3)
                continue
            if self._replay.is_set():
                self._replay.clear()
                continue
            # A recording stops at the end. Looping would fill the queue with repeats.
            self.ended = True
            self._republish()
            while not self._replay.wait(1):
                self.sync()
            self._replay.clear()
            self.ended = False

    def _play_once(self) -> None:
        video = self._open()
        if not video.isOpened():
            print(f"Can't open {self.source.split('@')[-1]}", flush=True)  # never print the password
            return
        self.connected = True
        self.tracker = Tracker()
        self.watcher.reset()
        rate = video.get(cv2.CAP_PROP_FPS) or self.fps
        step = max(1, round(rate / self.fps))
        position = 0
        started = time.monotonic()
        try:
            while not self._stop.is_set():
                self.sync()
                if self.is_live:
                    if not video.grab():
                        return
                    if time.monotonic() - started < 1 / self.fps:
                        continue  # throw away pictures we have no time for, so we never fall behind
                    started = time.monotonic()
                else:
                    if self._replay.is_set():
                        return
                    if self.viewers == 0:  # nobody is watching the recording, so hold it still
                        time.sleep(0.2)
                        started = time.monotonic() - position / rate
                        continue
                    # Where should the recording be by now? A slow computer skips ahead to keep time.
                    target = max(position + step, int((time.monotonic() - started) * rate))
                    while position < target:
                        if not video.grab():
                            return
                        position += 1
                    time.sleep(max(0, started + position / rate - time.monotonic()))
                ok, frame = video.retrieve()
                if not ok:
                    return
                self.process(frame)
        finally:
            self.connected = self.sees = False
            video.release()

    def _open(self) -> cv2.VideoCapture:
        if self.source.startswith("webcam:"):
            return cv2.VideoCapture(int(self.source.removeprefix("webcam:")))
        if self.is_live:
            # Give up after 5 seconds of silence, so an unplugged camera gets retried.
            limits = [cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 5000, cv2.CAP_PROP_READ_TIMEOUT_MSEC, 5000]
            return cv2.VideoCapture(self.source, cv2.CAP_FFMPEG, limits)
        return cv2.VideoCapture(self.source)

    def sync(self) -> None:
        # Only a recording can rest: a real camera must be watched whether or not anyone is looking.
        if self.rests and not self.is_live and self.viewers == 0 and not self.store.waiting:
            self.store.close()
            return
        if not self.store.waiting and time.monotonic() - self._last_sync < 1:
            return
        if not self.store.ok and time.monotonic() - self._last_sync < 3:
            return
        self._last_sync = time.monotonic()
        # A recording holds still when nobody watches, so for a recording it's enough that we are running.
        zone = self.store.sync(can_see=not self.is_live or (self.connected and self.sees))
        if zone is not None and zone != self.zone:
            self.zone = zone
            self.watcher.reset()

    def process(self, frame) -> list[dict]:
        started = time.monotonic()
        self.sees = shows_something(frame)
        tracks = self.tracker.update(self.detect(frame))
        self.speed = time.monotonic() - started
        jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 80])[1].tobytes()

        for track in tracks:
            if self.watcher.update(track.id, inside(feet(track.box), self.zone)):
                self.raised += 1
                if self.once and self.raised > 1:
                    continue
                self.store.waiting.append(
                    Alert(self.store.camera_id, track.label, track.score, track.box, self.zone, jpeg)
                )
        if self.store.places and self.sees:
            grey, now = small_grey(frame), datetime.now(UTC)
            people = [t.box for t in tracks if t.label == "person"]
            for place in self.store.places.values():
                place.look(people, grey, now)
            self.store.picture = jpeg
        self.watcher.forget(self.tracker.live_ids)
        boxes = [
            {"id": t.id, "label": t.label, "box": t.box, "inZone": self.watcher.is_in(t.id)}
            for t in tracks
        ]
        self._publish(boxes, jpeg)
        return boxes

    def _publish(self, boxes: list[dict], jpeg: bytes) -> None:
        self._last = (boxes, jpeg)
        header = {"boxes": boxes, "ended": self.ended, "saving": self.store.ok}
        self.latest = (self.latest[0] + 1, pack(header, jpeg))

    def _republish(self) -> None:
        if hasattr(self, "_last"):
            self._publish(*self._last)
