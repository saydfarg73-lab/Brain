#!/usr/bin/env bash
set -euo pipefail

# Termux / Android 11 ARM64 launch script for llama-server
# Uses Q8_0 KV cache to stay safe under Android lmkd at 8192 context.

MODEL_PATH="${1:-$HOME/models/Qwen3-1.7B-Q4_K_M.gguf}"
PORT="${2:-8089}"
CTX_SIZE="${CTX_SIZE:-8192}"
THREADS="${THREADS:-4}"
LORA_PATH="${LORA_PATH:-}"

if [ ! -f "$MODEL_PATH" ]; then
  echo "Error: Model file not found at $MODEL_PATH"
  exit 1
fi

ARGS=(
  -m "$MODEL_PATH"
  --host 127.0.0.1
  --port "$PORT"
  -c "$CTX_SIZE"
  -t "$THREADS"
  --cache-type-k q8_0
  --cache-type-v q8_0
  --flash-attn on
)

if [ -n "$LORA_PATH" ] && [ -f "$LORA_PATH" ]; then
  ARGS+=(--lora "$LORA_PATH")
fi

echo "Starting llama-server on http://127.0.0.1:$PORT (ctx=$CTX_SIZE, threads=$THREADS)"
exec llama-server "${ARGS[@]}"
