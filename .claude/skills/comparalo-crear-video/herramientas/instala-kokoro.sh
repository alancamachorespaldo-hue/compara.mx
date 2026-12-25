#!/usr/bin/env bash
# Voz Kokoro-82M (Apache-2.0) en ~/comparalo-video/kokoro. Se puede repetir: solo baja lo que falte.
set -e
K="${CMX_VIDEO:-$HOME/comparalo-video}/kokoro"; mkdir -p "$K"; cd "$K"
B=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main
baja(){ [ -s "$1" ] || { curl -fL --retry 3 -o "$1.parte" "$B/$2" && mv "$1.parte" "$1"; }; }
baja model.onnx onnx/model.onnx; baja tokenizer.json tokenizer.json
for v in em_alex am_liam; do baja $v.bin voices/$v.bin; done
[ -d node_modules/onnxruntime-node ] || { [ -f package.json ] || npm init -y >/dev/null; npm i onnxruntime-node --no-audit --no-fund; }
[ -d py/espeakng_loader ] || python -m pip install --target py espeakng-loader --no-deps -q
echo "Kokoro listo en $K"
