#!/usr/bin/env node
/**
 * Strict 4-Stage Weight Verifier for Android 11 ARM64 / Termux.
 * Verifies:
 *   1. File existence and non-placeholder size (exact byte match when specified, or >= minBytes).
 *   2. GGUF binary header ("GGUF" magic, supported version >= 2, tensor_count > 0).
 *   3. Streaming SHA-256 (~64KB RAM constant) compared against manifest or expected hash.
 *   4. Manifest source/revision lookup when verifying a registered candidate by filename or --manifest.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MANIFEST_PATH = path.join(__dirname, 'WEIGHTS_MANIFEST.json');

export const MIN_FULL_MODEL_BYTES = 50 * 1024 * 1024; // 50 MB minimum for full GGUF weights
export const MIN_LORA_BYTES = 256 * 1024; // 256 KB minimum for LoRA GGUF adapter

export function loadWeightsManifest(manifestPath = DEFAULT_MANIFEST_PATH) {
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

export function resolveManifestEntry(filePath, manifestPath = DEFAULT_MANIFEST_PATH) {
  if (!fs.existsSync(manifestPath)) return null;
  const manifest = loadWeightsManifest(manifestPath);
  const baseName = path.basename(filePath);
  if (manifest.existing_baseline?.official_filename === baseName) {
    return manifest.existing_baseline;
  }
  return (manifest.candidates || []).find((c) => c.filename === baseName) || null;
}

export async function verifyGgufFile(filePath, options = {}) {
  const opts = typeof options === 'string' ? { expectedSha256: options } : options || {};
  const {
    expectedSha256 = null,
    expectedBytes = null,
    isLora = false,
    manifestPath = DEFAULT_MANIFEST_PATH,
    requireKnownChecksum = false,
  } = opts;

  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { ok: false, status: 'REJECTED_MISSING', error: `File not found: ${resolved}` };
  }

  const manifestEntry = resolveManifestEntry(resolved, manifestPath);
  const targetBytes = expectedBytes ?? manifestEntry?.exact_bytes ?? null;
  const targetSha = expectedSha256 ?? manifestEntry?.sha256_verification ?? manifestEntry?.sha256 ?? null;
  const minBytes = isLora ? MIN_LORA_BYTES : MIN_FULL_MODEL_BYTES;

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    return { ok: false, status: 'REJECTED_NOT_FILE', error: 'Target path is not a regular file.' };
  }

  if (stat.size < minBytes) {
    return {
      ok: false,
      status: 'REJECTED_PLACEHOLDER_OR_TRUNCATED',
      size_bytes: stat.size,
      min_required_bytes: minBytes,
      error: `File too small (${stat.size} bytes < ${minBytes} bytes minimum). Dummy or truncated weight files are strictly rejected.`,
    };
  }

  if (targetBytes !== null && stat.size !== targetBytes) {
    return {
      ok: false,
      status: 'REJECTED_SIZE_MISMATCH',
      size_bytes: stat.size,
      expected_bytes: targetBytes,
      error: `Exact byte size mismatch: got ${stat.size}, expected ${targetBytes}.`,
    };
  }

  // Verify GGUF magic header ("GGUF" = 0x47 0x47 0x55 0x46), version (uint32 LE), tensor_count (uint64 LE)
  const fd = fs.openSync(resolved, 'r');
  const header = Buffer.alloc(16);
  const bytesRead = fs.readSync(fd, header, 0, 16, 0);
  fs.closeSync(fd);

  if (bytesRead < 16) {
    return { ok: false, status: 'REJECTED_CORRUPT_HEADER', error: 'GGUF header shorter than 16 bytes.' };
  }

  const magic = header.subarray(0, 4).toString('ascii');
  const ggufVersion = header.readUInt32LE(4);
  const tensorCount = Number(header.readBigUInt64LE(8));

  if (magic !== 'GGUF') {
    return {
      ok: false,
      status: 'REJECTED_INVALID_MAGIC',
      error: `Invalid magic header "${magic}". Expected "GGUF".`,
    };
  }
  if (ggufVersion < 2 || ggufVersion > 10) {
    return {
      ok: false,
      status: 'REJECTED_UNSUPPORTED_GGUF_VERSION',
      gguf_version: ggufVersion,
      error: `Unsupported GGUF format version ${ggufVersion}.`,
    };
  }
  if (!Number.isFinite(tensorCount) || tensorCount <= 0) {
    return {
      ok: false,
      status: 'REJECTED_ZERO_TENSORS',
      tensor_count: tensorCount,
      error: 'GGUF file declares 0 tensors; rejecting empty/stub header.',
    };
  }

  if (requireKnownChecksum && !targetSha) {
    return {
      ok: false,
      status: 'REJECTED_NO_REFERENCE_SHA256',
      error: 'No reference SHA-256 provided or found in manifest.',
    };
  }

  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(resolved, { highWaterMark: 1024 * 64 });
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', resolve);
    stream.on('error', reject);
  });

  const sha256 = hash.digest('hex');
  const checksumMatches = targetSha ? sha256.toLowerCase() === targetSha.toLowerCase() : null;

  if (targetSha && !checksumMatches) {
    return {
      ok: false,
      status: 'REJECTED_SHA256_MISMATCH',
      file: resolved,
      size_bytes: stat.size,
      gguf_magic: magic,
      gguf_version: ggufVersion,
      tensor_count: tensorCount,
      sha256,
      expected_sha256: targetSha,
      checksum_verified: false,
      error: 'SHA-256 mismatch against expected manifest checksum.',
    };
  }

  return {
    ok: true,
    status: checksumMatches ? 'VERIFIED_EXACT_MATCH' : 'VERIFIED_HEADER_ONLY_NO_MANIFEST_HASH',
    file: resolved,
    manifest_source: manifestEntry?.repo || null,
    manifest_revision: manifestEntry?.revision || null,
    manifest_license: manifestEntry?.license || null,
    size_bytes: stat.size,
    expected_bytes: targetBytes,
    gguf_magic: magic,
    gguf_version: ggufVersion,
    tensor_count: tensorCount,
    sha256,
    expected_sha256: targetSha,
    checksum_verified: checksumMatches,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const isLora = args.includes('--lora');
  const positional = args.filter((a) => !a.startsWith('--'));
  const target = positional[0];
  const expectedSha = positional[1] || null;
  const expectedBytes = positional[2] ? Number(positional[2]) : null;

  if (!target) {
    console.error('Usage: node weights/verify_weights.mjs <path-to-model.gguf> [expected-sha256] [expected-bytes] [--lora]');
    process.exit(1);
  }
  verifyGgufFile(target, { expectedSha256: expectedSha, expectedBytes, isLora })
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exit(2);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
