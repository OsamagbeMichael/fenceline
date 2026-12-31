#!/bin/sh
# Starts the camera service on port 8040.
cd "$(dirname "$0")" && exec uv run --env-file ../.env uvicorn fenceline.server:app --port 8040
