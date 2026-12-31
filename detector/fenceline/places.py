"""Watches a place, not a person: is somebody there, and are they moving?

A place is a guard's post or a stop on the patrol. Nothing here recognises who it is.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta

import cv2
import numpy as np

from .tracker import Box
from .zone import Point, feet, inside

GONE = timedelta(seconds=10)  # hidden for less than this is still the same visit
CHECK = timedelta(seconds=1)  # how often we compare the picture of the person with the last one
SHADE = 18  # how much a dot must change, out of 255, to count. Camera noise stays under this
MOVED = 0.06  # the share of the person's dots that must change. measure/stillness.py shows why


@dataclass
class Span:
    """A stretch of time. `id` is the database's number for it, once saved."""

    start: datetime
    end: datetime
    moved: datetime | None = None
    id: int | None = None
    unsaved: bool = True


def small_grey(frame) -> np.ndarray:
    """Small and blurred, so noise disappears and a turned head doesn't."""
    grey = cv2.cvtColor(cv2.resize(frame, (480, 270), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    return cv2.GaussianBlur(grey, (5, 5), 0).astype(np.int16)


def change(before: np.ndarray, now: np.ndarray, box: Box) -> float:
    """The share of dots inside the box that changed. A light going on changes them all equally, so that is taken off first."""
    h, w = now.shape
    area = np.s_[int(box[1] * h) : int(box[3] * h) + 1, int(box[0] * w) : int(box[2] * w) + 1]
    difference = now[area] - before[area]
    return float((np.abs(difference - np.median(difference)) > SHADE).mean())


class PlaceWatcher:
    def __init__(self, id: int, kind: str, zone: list[Point]):
        self.id = id
        self.kind = kind
        self.zone = zone
        self.looks: list[Span] = []  # when the camera could see this place at all
        self.visits: list[Span] = []  # when somebody was there
        self._before: tuple[np.ndarray, Box] | None = None  # the person, the last time they moved
        self._moved: datetime | None = None
        self._checked: datetime | None = None

    def _is_here(self, box: Box) -> bool:
        # A desk often hides a seated guard's feet, so at a post the middle of the body counts too.
        middle = ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)
        return inside(feet(box), self.zone) or (self.kind == "post" and inside(middle, self.zone))

    def look(self, people: list[Box], grey: np.ndarray, now: datetime) -> None:
        self._stretch(self.looks, now)
        here = [b for b in people if self._is_here(b)]
        if not here:
            return
        visit = self._stretch(self.visits, now)
        if self._checked is None or now - self._checked >= CHECK:
            self._checked = now
            # The box shakes a little by itself, so we compare the same part of the picture both times.
            if self._before is None or change(self._before[0], grey, self._before[1]) > MOVED:
                biggest = max(here, key=lambda b: (b[2] - b[0]) * (b[3] - b[1]))
                self._before, self._moved = (grey, biggest), now
        # Someone asleep can drop out of sight of the AI and come back. They haven't moved, so the clock keeps running.
        if visit.moved != self._moved:
            visit.moved, visit.unsaved = self._moved, True

    @staticmethod
    def _stretch(spans: list[Span], now: datetime) -> Span:
        if not spans or now - spans[-1].end > GONE:
            spans.append(Span(now, now))
        spans[-1].end, spans[-1].unsaved = now, True
        return spans[-1]

    def saved(self) -> None:
        """Forget finished stretches the database already has."""
        self.looks = [s for s in self.looks if s.unsaved or s is self.looks[-1]]
        self.visits = [s for s in self.visits if s.unsaved or s is self.visits[-1]]
