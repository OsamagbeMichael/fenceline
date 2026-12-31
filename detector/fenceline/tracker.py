"""Gives each person a number that stays with them from frame to frame.

The model looks at every picture fresh: it says "a person is here", never "the same person as before".
We match by overlap: the box that overlaps an old box most is almost always the same person.
"""

from dataclasses import dataclass

Box = tuple[float, float, float, float]


@dataclass
class Detection:
    box: Box  # x1, y1, x2, y2, each 0 to 1 so it fits any picture size
    label: str
    score: float


@dataclass
class Track:
    id: int
    box: Box
    label: str
    score: float
    missed: int = 0


def overlap(a: Box, b: Box) -> float:
    """Shared area divided by total area (IoU): 0 = apart, 1 = identical."""
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    shared = w * h
    area = lambda r: (r[2] - r[0]) * (r[3] - r[1])  # noqa: E731
    return shared / (area(a) + area(b) - shared)


class Tracker:
    def __init__(self, min_overlap: float = 0.2, max_missed: int = 15):
        self.min_overlap = min_overlap
        self.max_missed = max_missed  # frames someone may be hidden (behind a pillar) and keep their number
        self.tracks: list[Track] = []
        self._next_id = 1

    def update(self, detections: list[Detection]) -> list[Track]:
        """Returns the people and vehicles visible in this frame."""
        pairs = sorted(
            (
                (overlap(t.box, d.box), ti, di)
                for ti, t in enumerate(self.tracks)
                for di, d in enumerate(detections)
                if t.label == d.label
            ),
            reverse=True,
        )
        used_tracks: set[int] = set()
        used_detections: set[int] = set()
        for score, ti, di in pairs:
            if score < self.min_overlap:
                break
            if ti in used_tracks or di in used_detections:
                continue
            used_tracks.add(ti)
            used_detections.add(di)
            track, det = self.tracks[ti], detections[di]
            track.box, track.score, track.missed = det.box, det.score, 0

        for ti, track in enumerate(self.tracks):
            if ti not in used_tracks:
                track.missed += 1
        for di, det in enumerate(detections):
            if di not in used_detections:
                self.tracks.append(Track(self._next_id, det.box, det.label, det.score))
                self._next_id += 1

        self.tracks = [t for t in self.tracks if t.missed <= self.max_missed]
        return [t for t in self.tracks if t.missed == 0]

    @property
    def live_ids(self) -> set[int]:
        return {t.id for t in self.tracks}
