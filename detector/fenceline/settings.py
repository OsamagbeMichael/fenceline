"""Reads cameras.toml: which cameras to watch, and where each one's pictures come from."""

import os
import re
import tomllib
from pathlib import Path


def load_cameras(path: Path) -> dict[str, str]:
    """Returns {camera id: source}, with every ${NAME} filled in from the environment."""
    blocks = tomllib.loads(path.read_text()).get("camera", [])
    cameras = {}
    for block in blocks:
        if block["id"] in cameras:
            raise ValueError(f"{path.name} lists the camera {block['id']} twice")
        cameras[block["id"]] = re.sub(r"\$\{(\w+)\}", _from_env, block["source"])
    return cameras


def _from_env(match: re.Match) -> str:
    name = match[1]
    if not os.environ.get(name):
        raise ValueError(f"cameras.toml uses ${{{name}}}, but it isn't set in .env")
    return os.environ[name]
