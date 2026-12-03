#!/usr/bin/env bash
set -euo pipefail

# Download open-weights Google Gemma 4 E4B-it (Apache 2.0, ungated — no Hugging Face API key required)
# Usage:
#   ./scripts/clone_gemma4_e4b.sh           # Downloads full BF16 weights (~16.02 GB) into models/gemma-4-E4B-it/
#   ./scripts/clone_gemma4_e4b.sh --gguf    # Downloads Q4_0 GGUF + mmproj (~6.15 GB) into models/gemma-4-E4B-it-gguf/

MODE="${1:-bf16}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "$MODE" == "--gguf" ]]; then
  OUT_DIR="$ROOT_DIR/models/gemma-4-E4B-it-gguf"
  mkdir -p "$OUT_DIR"
  echo "Downloading google/gemma-4-E4B-it-qat-q4_0-gguf (~6.15 GB, no API key needed)..."
  curl -fL --progress-bar \
    "https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf/resolve/main/gemma-4-E4B_q4_0-it.gguf" \
    -o "$OUT_DIR/gemma-4-E4B_q4_0-it.gguf"
  curl -fL --progress-bar \
    "https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf/resolve/main/gemma-4-E4B-it-mmproj.gguf" \
    -o "$OUT_DIR/gemma-4-E4B-it-mmproj.gguf"
  echo "Done. Start llama-server with:"
  echo "  llama-server -m $OUT_DIR/gemma-4-E4B_q4_0-it.gguf --mmproj $OUT_DIR/gemma-4-E4B-it-mmproj.gguf --port 8080"
  echo "Then set LOCAL_GEMMA_BASE_URL=http://127.0.0.1:8080/v1"
else
  OUT_DIR="$ROOT_DIR/models/gemma-4-E4B-it"
  mkdir -p "$OUT_DIR"
  echo "Downloading google/gemma-4-E4B-it BF16 weights (~16.02 GB, Apache-2.0, no API key needed)..."
  for f in README.md chat_template.jinja config.json generation_config.json processor_config.json tokenizer_config.json tokenizer.json model.safetensors; do
    echo " -> $f"
    curl -fL --progress-bar \
      "https://huggingface.co/google/gemma-4-E4B-it/resolve/main/$f" \
      -o "$OUT_DIR/$f"
  done
  echo "Done. Start the local keyless server (requires >=16 GB VRAM/RAM + PyTorch/Transformers):"
  echo "  python3 training/gemma4_local_server.py --model-dir $OUT_DIR --port 8080"
  echo "Then set LOCAL_GEMMA_BASE_URL=http://127.0.0.1:8080/v1"
fi
