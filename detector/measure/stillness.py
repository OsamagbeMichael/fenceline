"""How much does the picture of a standing person change each second, awake and frozen? Sets MOVED in places.py.

    uv run python measure/stillness.py
"""

import cv2

from fenceline.model import Detector
from fenceline.places import MOVED, change, small_grey

model = Detector("assets/yolox_s.onnx")


def measure(name: str, path: str, start: int, end: int) -> None:
    video = cv2.VideoCapture(path)
    video.set(cv2.CAP_PROP_POS_FRAMES, start * 15)
    before, longest, still, seen = None, 0, 0, []
    for _ in range(start, end):
        for _ in range(15):
            ok, frame = video.read()
        if not ok:
            break
        people = [d for d in model(frame) if d.label == "person"]
        grey = small_grey(frame)
        if before is None:
            if people:
                before = (grey, people[0].box)
            continue
        share = change(before[0], grey, before[1])
        seen.append(share)
        if share > MOVED and people:
            before, still = (grey, people[0].box), 0
        else:
            still += 1
            longest = max(longest, still)
    print(f"{name:22} least {min(seen):.3f}  most {max(seen):.3f}  longest without moving: {longest} s of {len(seen)} s")


measure("awake, standing", "assets/warehouse.mp4", 16, 26)
measure("awake, standing again", "assets/warehouse.mp4", 60, 71)
measure("frozen, with noise", "assets/guard-post.mp4", 11, 71)
