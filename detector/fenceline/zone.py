"""The rule: has a tracked person or vehicle just stepped into the zone?

Pure Python with no camera, model or database, so every case can be tested in milliseconds.
"""

from dataclasses import dataclass, field

Point = tuple[float, float]


def inside(point: Point, polygon: list[Point]) -> bool:
    """Ray casting: walk right from the point and count the edges crossed. Odd means inside."""
    if len(polygon) < 3:
        return False
    x, y = point
    result = False
    x1, y1 = polygon[-1]
    for x2, y2 in polygon:
        crosses_height = (y1 > y) != (y2 > y)
        if crosses_height and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            result = not result
        x1, y1 = x2, y2
    return result


def feet(box: tuple[float, float, float, float]) -> Point:
    """The middle of the box's bottom edge: where the person touches the ground.

    Why not the centre: a tall person standing in front of a zone overlaps it on screen
    without being in it.
    """
    x1, _, x2, y2 = box
    return ((x1 + x2) / 2, y2)


@dataclass
class ZoneWatcher:
    """Says yes once per visit, after `confirm` frames inside in a row.

    One frame isn't enough: a box that jitters over the line would raise a false alert.
    Leaving takes `confirm` frames too, so jitter on the way out can't raise a second one.
    """

    confirm: int = 4
    _count: dict[int, int] = field(default_factory=dict)
    _in_zone: set[int] = field(default_factory=set)

    def update(self, track_id: int, is_inside: bool) -> bool:
        was_in = track_id in self._in_zone
        if is_inside == was_in:
            self._count.pop(track_id, None)
            return False
        self._count[track_id] = self._count.get(track_id, 0) + 1
        if self._count[track_id] < self.confirm:
            return False
        self._count.pop(track_id)
        if is_inside:
            self._in_zone.add(track_id)
            return True
        self._in_zone.discard(track_id)
        return False

    def is_in(self, track_id: int) -> bool:
        return track_id in self._in_zone

    def forget(self, live_ids: set[int]) -> None:
        """Drop people who have left the picture."""
        self._in_zone &= live_ids
        self._count = {k: v for k, v in self._count.items() if k in live_ids}

    def reset(self) -> None:
        self._in_zone.clear()
        self._count.clear()
