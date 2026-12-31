"""What a drone's camera sees. It only looks: a drone never raises an alert, because a person already sent it."""

import psycopg

from .tracker import Detection, Tracker

SURE = 4  # looks at the same person before we say so, the same patience as a zone alert


class Lookout:
    def __init__(self) -> None:
        self.tracker = Tracker()
        self.looks: dict[int, int] = {}

    def update(self, found: list[Detection]) -> tuple[list[dict], int]:
        """The boxes to draw, and how many people we are sure about."""
        tracks = self.tracker.update(found)
        self.looks = {id: n for id, n in self.looks.items() if id in self.tracker.live_ids}
        for t in tracks:
            self.looks[t.id] = self.looks.get(t.id, 0) + 1
        people = sum(t.label == "person" and self.looks[t.id] >= SURE for t in tracks)
        return [{"id": t.id, "label": t.label, "box": t.box, "inZone": False} for t in tracks], people


def save_spotted(url: str, flight: int, people: int, picture: bytes) -> bool:
    """Writes down the first sight of someone, with the picture. Only for a drone that is in the air."""
    try:
        with psycopg.connect(url, autocommit=True, connect_timeout=2) as conn:
            conn.execute(
                "UPDATE flights SET spotted_at = now(), people = %s, picture = %s"
                " WHERE id = %s AND spotted_at IS NULL AND lands_at > now()",
                [people, picture, flight],
            )
        return True
    except psycopg.Error as error:
        print(f"Can't save what the drone saw, will try again: {error}", flush=True)
        return False
