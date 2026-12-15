#!/usr/bin/env bash
set -euo pipefail

# Canary Rollout Script for Termux (Android 11 ARM64)
# Runs the new brain on port 8089 without modifying port 8080 or existing Qwen3-1.7B files.

MODEL_PATH="${1:-$HOME/models/Qwen3-1.7B-Q4_K_M.gguf}"
CANARY_PORT="${CANARY_PORT:-8089}"
PID_FILE="$(cd "$(dirname "$0")" && pwd)/.canary_llama.pid"

if [ ! -f "$MODEL_PATH" ]; then
  echo "Error: Model file not found at $MODEL_PATH"
  exit 1
fi

echo "[1/3] Verifying candidate weights integrity..."
node "$(cd "$(dirname "$0")/.." && pwd)/weights/verify_weights.mjs" "$MODEL_PATH"

echo "[2/3] Running cognitive acceptance tests..."
node "$(cd "$(dirname "$0")/.." && pwd)/tests/run_acceptance_tests.mjs"

echo "[3/3] Launching canary llama-server on port $CANARY_PORT (production untouched)..."
nohup bash "$(cd "$(dirname "$0")/.." && pwd)/inference/termux_llama_server.sh" "$MODEL_PATH" "$CANARY_PORT" \
  > "$(dirname "$0")/canary_llama.log" 2>&1 &
echo $! > "$PID_FILE"
echo "Canary llama-server started with PID $(cat "$PID_FILE"). Run integration/rollback.sh to stop."
