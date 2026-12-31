#!/bin/sh
# Downloads the detection model (34 MB, Apache 2.0) and checks it is exactly the file this project was tested with.
set -e
cd "$(dirname "$0")/assets"
curl -fL -o yolox_s.onnx https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx
echo "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063  yolox_s.onnx" | shasum -a 256 -c
