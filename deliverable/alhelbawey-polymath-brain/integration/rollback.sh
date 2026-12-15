#!/usr/bin/env bash
set -euo pipefail

PID_FILE="$(cd "$(dirname "$0")" && pwd)/.canary_llama.pid"

if [ -f "$PID_FILE" ]; then
  PID="$(cat "$PID_FILE")"
  if kill -0 "$PID" 2>/dev/null; then
    kill "$PID"
    echo "Stopped canary llama-server (PID $PID). Baseline production environment remains untouched."
  else
    echo "Canary process $PID is not running."
  fi
  rm -f "$PID_FILE"
else
  echo "No canary PID file found. Nothing to roll back."
fi
