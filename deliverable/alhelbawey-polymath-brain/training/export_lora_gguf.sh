#!/usr/bin/env bash
set -euo pipefail

# Converts a genuinely trained PEFT LoRA adapter into GGUF LoRA for llama.cpp on Termux.
LLAMA_CPP_DIR="${LLAMA_CPP_DIR:-$HOME/llama.cpp}"
ADAPTER_DIR="${1:-./weights/trained/dpo_lora_qwen3_4b}"
BASE_HF_MODEL="${2:-Qwen/Qwen3-4B}"
OUT_GGUF="${3:-./weights/trained/alhelbawey-polymath-v1-lora.gguf}"

if [ ! -d "$ADAPTER_DIR" ]; then
  echo "Error: Adapter directory '$ADAPTER_DIR' does not exist. Run training first."
  exit 1
fi

python3 "$LLAMA_CPP_DIR/convert_lora_to_gguf.py" \
  --base "$BASE_HF_MODEL" \
  --outfile "$OUT_GGUF" \
  "$ADAPTER_DIR"

sha256sum "$OUT_GGUF" > "${OUT_GGUF}.sha256"
echo "Generated GGUF LoRA and SHA-256: $OUT_GGUF"
