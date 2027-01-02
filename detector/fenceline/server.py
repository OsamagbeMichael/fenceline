"""Serves every camera to signed-in viewers, each over its own WebSocket."""

import asyncio
import contextlib
import json
import os
import threading
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from .camera import FPS, Camera
from .drone import Lookout, save_spotted
from .model import Detector
from .passes import is_valid
from .settings import load_cameras
from .store import Store

ROOT = Path(__file__).parent.parent
SECRET = os.environ["STREAM_SECRET"]
if len(SECRET) < 32:
    raise SystemExit("STREAM_SECRET must be at least 32 characters. Make one: openssl rand -hex 32")
DATABASE = os.environ["DETECTOR_DATABASE_URL"]

PICTURES_PER_SECOND = 30  # shared by all cameras, so adding one slows the others a little, not the Mac
MAX_PRACTICE = 6  # exercises and drone views at once. The next browser waits and keeps trying
MAX_PICTURE = 600_000  # bytes; an exercise picture is about 60,000
ON_DEMAND = os.environ.get("ON_DEMAND") == "true"  # a free host that sleeps when nobody is connected

practising = 0
model = Detector(ROOT / "assets" / "yolox_s.onnx")
turn = threading.Lock()


def detect(frame):
    """One model serves every camera. They take turns, so ten cameras don't need ten copies in memory."""
    with turn:
        return model(frame)


sources = load_cameras(ROOT / "cameras.toml")
rate = max(4, min(FPS, PICTURES_PER_SECOND // max(1, len(sources))))
cameras = {id: Camera(source, detect, Store(DATABASE, id), rate, rests=ON_DEMAND) for id, source in sources.items()}


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    for camera in cameras.values():
        camera.start()
    yield
    for camera in cameras.values():
        camera.stop()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
def health() -> dict:
    return {
        id: {
            "connected": c.connected,
            "saving": c.store.ok,
            "waiting": len(c.store.waiting),
            "viewers": c.viewers,
            "msPerPicture": round(c.speed * 1000),
        }
        for id, c in cameras.items()
    }


async def _admit(socket: WebSocket) -> dict | None:
    """Checks the pass. It comes as the first message, not in the address, so it never lands in server logs."""
    await socket.accept()
    try:
        hello = json.loads(await asyncio.wait_for(socket.receive_text(), timeout=5))
        if is_valid(str(hello["pass"]), SECRET):
            return hello
    except (TimeoutError, WebSocketDisconnect, KeyError, TypeError, ValueError):
        pass
    with contextlib.suppress(RuntimeError):
        await socket.close(code=4401)
    return None


@contextlib.asynccontextmanager
async def _practice_place(socket: WebSocket):
    """Says whether there was room. Every practice view needs the model, so a crowd would freeze the site for everyone."""
    global practising
    if practising >= MAX_PRACTICE:
        await socket.close(code=1013)
        yield False
        return
    practising += 1
    try:
        yield True
    finally:
        practising -= 1


@app.websocket("/stream")
async def stream(socket: WebSocket) -> None:
    hello = await _admit(socket)
    if not hello:
        return
    camera = cameras.get(str(hello.get("camera")))
    if not camera:
        await socket.close(code=4404)
        return

    camera.viewers += 1
    commands = asyncio.create_task(_listen(socket, camera))
    seen = 0
    try:
        while not commands.done():
            number, message = camera.latest
            if number != seen:
                seen = number
                await socket.send_bytes(message)
            await asyncio.sleep(0.02)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        camera.viewers -= 1
        commands.cancel()


async def _listen(socket: WebSocket, camera: Camera) -> None:
    with contextlib.suppress(WebSocketDisconnect, RuntimeError, KeyError):
        while True:
            if await socket.receive_text() == "replay":
                camera.replay()


@app.websocket("/exercise")
async def exercise(socket: WebSocket) -> None:
    """The practice site is a 3D scene drawn in the browser. Its security camera's pictures come here.

    They go through the same model, tracker and zone rule as a real camera, so the exercise
    can't raise an alert that the AI didn't actually see.
    """
    if not await _admit(socket):
        return
    async with _practice_place(socket) as room:
        if room:
            await _exercise(socket)


async def _exercise(socket: WebSocket) -> None:
    camera = Camera("browser", detect, Store(DATABASE, "exercise"), once=True)
    try:
        while True:
            data = await socket.receive_bytes()
            if len(data) > MAX_PICTURE:
                break
            boxes = await asyncio.to_thread(_look, camera, data)
            await socket.send_text(json.dumps({"boxes": boxes, "saving": camera.store.ok}))
    except (WebSocketDisconnect, RuntimeError, KeyError):
        pass
    finally:
        await asyncio.to_thread(camera.sync)
        camera.store.close()


@app.websocket("/drone")
async def drone(socket: WebSocket) -> None:
    """The practice drone's pictures come from the same 3D scene, seen from the air."""
    hello = await _admit(socket)
    if not hello:
        return
    async with _practice_place(socket) as room:
        if room:
            await _drone(socket, hello.get("flight"))


async def _drone(socket: WebSocket, flight: object) -> None:
    lookout = Lookout()
    saved, saving = not isinstance(flight, int), True
    tried = 0.0
    try:
        while True:
            data = await socket.receive_bytes()
            if len(data) > MAX_PICTURE:
                break
            frame = _open(data)
            found = await asyncio.to_thread(detect, frame) if frame is not None else []
            boxes, people = lookout.update(found)
            if people and not saved and time.monotonic() - tried > 3:
                tried = time.monotonic()
                saved = saving = await asyncio.to_thread(save_spotted, DATABASE, flight, people, data)
            await socket.send_text(json.dumps({"boxes": boxes, "saving": saving}))
    except (WebSocketDisconnect, RuntimeError, KeyError):
        pass


def _open(data: bytes) -> np.ndarray | None:
    frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    return None if frame is None or max(frame.shape) > 1920 else frame


def _look(camera: Camera, data: bytes) -> list[dict]:
    frame = _open(data)
    if frame is None:
        return []
    camera.sync()
    return camera.process(frame)
