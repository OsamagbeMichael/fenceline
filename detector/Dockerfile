# The camera service. Built from the project folder: docker build -f detector/Dockerfile .
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim
WORKDIR /app/detector
COPY detector/pyproject.toml detector/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
RUN mkdir assets
# The same model file as get-model.sh. The build stops if even one byte is different.
ADD --chmod=644 --checksum=sha256:c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063 \
  https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx assets/yolox_s.onnx
COPY detector/assets assets
COPY detector/cameras.toml ./
COPY detector/fenceline fenceline
USER nobody
CMD [".venv/bin/uvicorn", "fenceline.server:app", "--host", "0.0.0.0", "--port", "8040", "--no-access-log"]
