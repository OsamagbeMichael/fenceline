"""How well does the detector find people by day, at night and in rain?

Uses real street photos from BDD100K (Berkeley DeepDrive), where people drew a box around each pedestrian.
The photos are downloaded for this check only and are not part of the project.

    uv run python measure/conditions.py /path/to/a/folder/for/the/photos
"""

import json
import random
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2

sys.path.insert(0, str(Path(__file__).parent.parent))
from fenceline.model import Detector  # noqa: E402
from fenceline.tracker import overlap  # noqa: E402

BASE = "https://huggingface.co/datasets/dgural/bdd100k/resolve/main/"
PHOTOS = 120  # per condition
# A person shorter than a tenth of the picture is too far away for a zone alert to matter.
MIN_HEIGHT = 0.10
CONDITIONS = {
    "Day, clear": ("daytime", {"clear"}),
    "Day, rain": ("daytime", {"rainy"}),
    "Night, clear": ("night", {"clear"}),
    "Night, rain": ("night", {"rainy"}),
}


def label(sample: dict, field: str) -> str:
    return (sample.get(field) or {}).get("label", "")


def people(sample: dict) -> list[dict]:
    found = (sample.get("detections") or {}).get("detections", [])
    return [d for d in found if d["label"] in ("person", "pedestrian", "rider")]


def as_box(d: dict) -> tuple[float, float, float, float]:
    x, y, w, h = d["bounding_box"]
    return (x, y, x + w, y + h)


def fetch(url: str, path: Path) -> None:
    if not path.exists():
        part = path.with_suffix(".part")
        urllib.request.urlretrieve(url, part)
        part.rename(path)


def main(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    fetch(BASE + "samples.json", folder / "samples.json")
    samples = json.loads((folder / "samples.json").read_text())["samples"]
    chosen = {}
    for name, (time, weather) in CONDITIONS.items():
        fits = [
            s for s in samples
            if label(s, "timeofday") == time and label(s, "weather") in weather
            and any(d["bounding_box"][3] >= MIN_HEIGHT for d in people(s))
        ]
        random.Random(7).shuffle(fits)  # the same photos every run
        chosen[name] = fits[:PHOTOS]

    jobs = [(BASE + s["filepath"], folder / Path(s["filepath"]).name) for g in chosen.values() for s in g]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda job: fetch(*job), jobs))

    detector = Detector(Path(__file__).parent.parent / "assets" / "yolox_s.onnx")
    print(f"{'Condition':14}{'Photos':>8}{'People':>8}{'Found':>8}{'False boxes per 100 photos':>29}")
    for name, group in chosen.items():
        total = found = false = 0
        for sample in group:
            frame = cv2.imread(str(folder / Path(sample["filepath"]).name))
            everyone = [as_box(d) for d in people(sample)]
            near = [b for b in everyone if b[3] - b[1] >= MIN_HEIGHT]
            guesses = [d.box for d in detector(frame) if d.label == "person"]
            total += len(near)
            found += sum(any(overlap(b, g) >= 0.5 for g in guesses) for b in near)
            # A box counts as false only if it barely touches every person drawn, near or far.
            false += sum(all(overlap(b, g) < 0.1 for b in everyone) for g in guesses)
        print(f"{name:14}{len(group):8}{total:8}{found / max(1, total):8.0%}{100 * false / max(1, len(group)):29.0f}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
