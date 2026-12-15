#!/usr/bin/env bash
set -euo pipefail

# Safe sandboxed download script for candidate weights.
# Uses pinned Hugging Face revisions, exact expected bytes, and SHA-256 from WEIGHTS_MANIFEST.json.
# NEVER touches or overwrites existing Qwen3-1.7B weights.

WEIGHTS_DIR="$(cd "$(dirname "$0")" && pwd)"
CANDIDATE_DIR="$WEIGHTS_DIR/candidates"
MANIFEST="$WEIGHTS_DIR/WEIGHTS_MANIFEST.json"
mkdir -p "$CANDIDATE_DIR"

MODEL_CHOICE="${1:-qwen3-4b-q4_k_m}"

read -r URL OUT EXPECTED_SHA EXPECTED_BYTES < <(node -e "
  const fs = require('fs');
  const m = JSON.parse(fs.readFileSync('$MANIFEST', 'utf8'));
  const choice = '$MODEL_CHOICE';
  const entry = m.candidates.find(c => c.id === choice || c.id.startsWith(choice));
  if (!entry) {
    console.error('Unknown candidate:', choice, 'Available:', m.candidates.map(c=>c.id).join(', '));
    process.exit(1);
  }
  console.log(entry.download_url, '$CANDIDATE_DIR/' + entry.filename, entry.sha256_verification, entry.exact_bytes);
")

echo "[1/3] Manifest resolved: $MODEL_CHOICE"
echo "      Expected bytes:  $EXPECTED_BYTES"
echo "      Expected SHA256: $EXPECTED_SHA"

echo "[2/3] Downloading to isolated sandbox: $OUT"
curl -fL -C - -o "$OUT" "$URL"

echo "[3/3] Running strict 4-stage GGUF + SHA-256 verification..."
node "$WEIGHTS_DIR/verify_weights.mjs" "$OUT" "$EXPECTED_SHA" "$EXPECTED_BYTES"
