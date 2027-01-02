"""Runs YOLOX-s (Apache 2.0) on one picture and returns the people and vehicles in it."""

import os
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from .tracker import Detection

ort.disable_telemetry_events()  # the library can report its use to its maker. Ours stays quiet

SIZE = 640
# Positions in the 80-item COCO list the model was trained on. We ignore the other 75.
LABELS = {0: "person", 1: "bicycle", 2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}


def processors() -> int:
    """How many this program may use. More threads than processors makes them fight, and each picture takes longer."""
    return len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count() or 1


class Detector:
    # min_score 0.35 was chosen by measuring: see measure/conditions.py and the README. At 0.45 we missed
    # more people at night. A few extra wrong boxes are fine: an alert needs four pictures in a row.
    def __init__(self, path: Path, threads: int = int(os.environ.get("DETECTOR_THREADS") or min(4, processors())), min_score: float = 0.35):
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        # Apple's CoreML is about 5 times faster on a Mac. Anywhere else we use the processor.
        providers: list = ["CPUExecutionProvider"]
        if "CoreMLExecutionProvider" in ort.get_available_providers():
            providers.insert(0, ("CoreMLExecutionProvider", {"ModelFormat": "MLProgram"}))
        self.session = ort.InferenceSession(str(path), options, providers=providers)
        self.input_name = self.session.get_inputs()[0].name
        self.min_score = min_score
        self.grid, self.stride = _grid()

    def __call__(self, frame: np.ndarray) -> list[Detection]:
        height, width = frame.shape[:2]
        # Shrink to fit a 640 square and pad with grey, so nobody gets stretched.
        ratio = min(SIZE / height, SIZE / width)
        small = cv2.resize(frame, (int(width * ratio), int(height * ratio)))
        square = np.full((SIZE, SIZE, 3), 114, dtype=np.uint8)
        square[: small.shape[0], : small.shape[1]] = small
        batch = square.transpose(2, 0, 1)[None].astype(np.float32)

        out = self.session.run(None, {self.input_name: batch})[0][0]

        # The model answers relative to a grid square. Turn that back into pixels.
        centre = (out[:, :2] + self.grid) * self.stride / ratio
        size = np.exp(out[:, 2:4]) * self.stride / ratio
        wanted = list(LABELS)
        scores = out[:, 4:5] * out[:, 5:][:, wanted]
        best = scores.argmax(1)
        score = scores[np.arange(len(scores)), best]

        keep = score >= self.min_score
        corner = (centre - size / 2)[keep]
        size, score, best = size[keep], score[keep], best[keep]
        # The model often reports one person several times. Keep the surest box of each pile.
        boxes = np.concatenate([corner, size], 1).tolist()
        chosen = cv2.dnn.NMSBoxesBatched(boxes, score.tolist(), best.tolist(), self.min_score, 0.45)

        found = []
        for i in chosen:
            x, y, w, h = boxes[i]
            box = (
                max(0.0, x / width),
                max(0.0, y / height),
                min(1.0, (x + w) / width),
                min(1.0, (y + h) / height),
            )
            found.append(Detection(box, LABELS[wanted[best[i]]], float(score[i])))
        return found


def _grid() -> tuple[np.ndarray, np.ndarray]:
    grids, strides = [], []
    for stride in (8, 16, 32):
        n = SIZE // stride
        ys, xs = np.mgrid[:n, :n]
        grids.append(np.stack([xs.ravel(), ys.ravel()], 1))
        strides.append(np.full((n * n, 1), stride))
    return np.concatenate(grids), np.concatenate(strides)
