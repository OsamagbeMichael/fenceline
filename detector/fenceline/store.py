"""Everything the camera service says to Postgres."""

import json
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

import psycopg

from .places import PlaceWatcher, Span

PICTURE_EVERY = 20  # seconds between pictures of a guard's post. Only the newest is kept
SAY_EVERY = 5  # seconds. The website calls a camera down after 20 seconds of silence


@dataclass
class Alert:
    camera_id: str
    label: str
    score: float
    box: tuple[float, float, float, float]
    zone: list[tuple[float, float]]
    snapshot: bytes
    # When the camera saw it. Saving can happen minutes later if the database was away.
    seen_at: datetime = field(default_factory=lambda: datetime.now(UTC))


class Store:
    def __init__(self, url: str, camera_id: str):
        self.url = url
        self.camera_id = camera_id
        self.waiting: list[Alert] = []  # alerts not saved yet
        self.places: dict[int, PlaceWatcher] = {}
        self.picture = b""  # what the camera shows now
        self._pictured = float("-inf")
        self.ok = True
        self._said = float("-inf")
        self._conn: psycopg.Connection | None = None

    def sync(self, can_see: bool = False) -> list[tuple[float, float]] | None:
        """Saves waiting alerts, says whether the camera can see, and returns the current zone, or None if the database is away.

        An alert leaves the waiting list only after Postgres has it, so a database restart
        delays alerts and never loses them.
        """
        try:
            if self._conn is None or self._conn.closed:
                self._conn = psycopg.connect(self.url, autocommit=True, connect_timeout=2)
            while self.waiting:
                self._insert(self.waiting[0])
                self.waiting.pop(0)
            if can_see and time.monotonic() - self._said > SAY_EVERY:
                self._conn.execute("UPDATE cameras SET seen_at = now() WHERE id = %s", [self.camera_id])
                self._said = time.monotonic()
            self._sync_places()
            row = self._conn.execute(
                "SELECT zone FROM cameras WHERE id = %s", [self.camera_id]
            ).fetchone()
            self.ok = True
            return [tuple(p) for p in row[0]] if row else []
        except psycopg.Error as error:
            if self.ok:
                print(f"Database problem, will keep trying: {error}", flush=True)
            self.ok = False
            self.close()
            return None

    def _sync_places(self) -> None:
        rows = self._conn.execute(
            "SELECT id, kind, zone FROM places WHERE camera_id = %s AND removed_at IS NULL", [self.camera_id]
        ).fetchall()
        known, places = self.places, {}
        for id, kind, zone in rows:
            corners = [tuple(p) for p in zone]
            same = id in known and known[id].zone == corners
            places[id] = known[id] if same else PlaceWatcher(id, kind, corners)
        for place in known.values():
            for span in place.looks:
                self._save("looks", place.id, span)
            for span in place.visits:
                self._save("visits", place.id, span)
            place.saved()
        if self.picture and time.monotonic() - self._pictured > PICTURE_EVERY:
            for place in known.values():
                if place.kind == "post":
                    self._conn.execute("UPDATE places SET picture = %s WHERE id = %s", [self.picture, place.id])
            self._pictured = time.monotonic()
            self.picture = b""
        self.places = places

    def _save(self, table: str, place_id: int, span: Span) -> None:
        if not span.unsaved:
            return
        moved, values = (", moved_at", [span.moved]) if table == "visits" else ("", [])
        if span.id is None:
            marks = ", %s" * len(values)
            span.id = self._conn.execute(
                f"INSERT INTO {table} (place_id, started_at, until_at{moved}) VALUES (%s, %s, %s{marks}) RETURNING id",
                [place_id, span.start, span.end, *values],
            ).fetchone()[0]
        else:
            change = f"{moved} = %s" if moved else ""
            self._conn.execute(f"UPDATE {table} SET until_at = %s{change} WHERE id = %s", [span.end, *values, span.id])
        span.unsaved = False

    def close(self) -> None:
        if self._conn:
            self._conn.close()

    def _insert(self, a: Alert) -> None:
        self._conn.execute(
            "INSERT INTO alerts (camera_id, label, score, box, zone, snapshot, created_at) VALUES (%s, %s, %s, %s, %s, %s, %s)",
            [a.camera_id, a.label, a.score, json.dumps(a.box), json.dumps(a.zone), a.snapshot, a.seen_at],
        )
