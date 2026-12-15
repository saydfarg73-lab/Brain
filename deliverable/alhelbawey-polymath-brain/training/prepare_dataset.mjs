#!/usr/bin/env node
/**
 * Real Dataset Preparation, Provenance/License Gate & Zero-Leakage Cluster Splitter (v2.1)
 * Fixes:
 *   1. Never treats bare `license: "Apache-2.0"` + arbitrary string as sufficient without verifiable provenance (`source_uri` / manifest / `provenance_verified`).
 *   2. Checks BOTH prompt AND response similarity (word 1/2-grams + char 3-grams + paraphrase canonicalization).
 *   3. Auto-clusters paraphrases via Union-Find before splitting so near-duplicates cannot cross splits.
 *   4. Performs full cross-split pairwise leakage verification (not just cluster_id equality).
 *   5. Uses deterministic seeded PRNG (`seed`) and rejects empty train/val/test splits (`splits_valid: false`).
 *   6. Outputs a complete acceptance/rejection audit report (`accepted`, `rejected`, reasons, sources, licenses).
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.resolve(__dirname, '../DATASET_MANIFEST.json');

export const ALLOWED_LICENSES = new Set([
  'Apache-2.0',
  'MIT',
  'CC-BY-4.0',
  'CC-BY-SA-4.0',
  'CC0',
  'ODC-By',
  'Public Domain',
  'Public Domain Statute',
]);

const UNVERIFIED_SOURCE_TOKENS = new Set([
  '', 'unknown', 'internal', 'internet', 'web', 'scraped', 'scrape', 'anonymous', 'random', 'none', 'n/a',
]);

export function loadKnownManifestProvenance() {
  if (!fs.existsSync(MANIFEST_PATH)) return new Map();
  try {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    const map = new Map();
    for (const ds of manifest.datasets || []) {
      if (ds.provenance_url) {
        map.set(ds.provenance_url, ds.license);
      }
      if (ds.id) {
        map.set(ds.id, ds.license);
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

export function normalizeForDedup(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    // Light Arabic paraphrase canonicalization so reworded prompts cluster together
    .replace(/\b(ما هو|ما هي|عرف|اشرح لي|اشرح|وضح لي|وضح)\b/g, 'ما')
    .replace(/\b(احسب لي|احسب|ما قيمه|كم يساوي)\b/g, 'احسب')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildFeatureSet(normText) {
  const words = normText.split(' ').filter(Boolean);
  const features = new Set(words);
  for (let i = 0; i < words.length - 1; i++) {
    features.add(`${words[i]}_${words[i + 1]}`);
  }
  const compact = normText.replace(/\s+/g, ' ');
  for (let i = 0; i <= compact.length - 3; i++) {
    features.add(`c:${compact.slice(i, i + 3)}`);
  }
  return features;
}

export function computeHybridSimilarity(normA, normB) {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const setA = buildFeatureSet(normA);
  const setB = buildFeatureSet(normB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const f of setA) {
    if (setB.has(f)) intersection++;
  }
  return intersection / (setA.size + setB.size - intersection);
}

function verifyProvenanceAndLicense(item, knownProvenance) {
  const license = String(item?.license || '').trim();
  const source = String(item?.source || '').trim();
  const sourceUri = String(item?.source_uri || item?.provenance_url || item?.dataset_id || '').trim();
  const licenseLower = license.toLowerCase();

  if (!license || !ALLOWED_LICENSES.has(license) || /nc|nd|proprietary|unverified/i.test(licenseLower)) {
    return { ok: false, reason: 'DISALLOWED_OR_UNSPECIFIED_LICENSE' };
  }
  if (!source || UNVERIFIED_SOURCE_TOKENS.has(source.toLowerCase())) {
    return { ok: false, reason: 'MISSING_OR_GENERIC_SOURCE' };
  }

  // Reject bare license strings without verifiable URI / manifest entry / provenance evidence
  const hasValidUri = /^(https?:\/\/|internal:\/\/|doi:|urn:)/i.test(sourceUri);
  const matchesManifest = knownProvenance.has(sourceUri) || (item?.dataset_id && knownProvenance.has(item.dataset_id));
  const explicitlyVerified = item?.provenance_verified === true && Boolean(sourceUri || item?.license_evidence);

  if (!hasValidUri && !matchesManifest && !explicitlyVerified) {
    return {
      ok: false,
      reason: 'UNVERIFIED_PROVENANCE_NO_SOURCE_URI_OR_MANIFEST',
    };
  }

  return { ok: true, license, source, source_uri: sourceUri || item?.dataset_id || source };
}

function mulberry32(seed) {
  let a = Number(seed) >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cleanAndSplitDataset(records, benchmarks = [], options = {}) {
  const {
    jaccardContaminationThreshold = 0.68,
    paraphraseClusterThreshold = 0.62,
    trainRatio = 0.80,
    valRatio = 0.10,
    seed = 42,
    requireLicenseAndSource = true,
    requireNonEmptySplits = true,
  } = options;

  const knownProvenance = loadKnownManifestProvenance();
  const normalizedBenchmarks = (Array.isArray(benchmarks) ? benchmarks : [])
    .map((b) => {
      if (typeof b === 'string') return { prompt: normalizeForDedup(b), response: '' };
      return {
        prompt: normalizeForDedup(b?.prompt || ''),
        response: normalizeForDedup(b?.response || b?.reference || ''),
      };
    })
    .filter((b) => b.prompt || b.response);

  const seenHashes = new Set();
  const promptAnswers = new Map();
  const rejectedRecords = [];
  const byLicense = {};
  const bySource = {};

  const stats = {
    seed,
    input_total: records.length,
    rejected_invalid: 0,
    rejected_unlicensed_or_missing_source: 0,
    rejected_exact_duplicate: 0,
    rejected_contaminated: 0,
    rejected_contradiction: 0,
    kept_clean: 0,
    clusters_count: 0,
    cross_split_leakage_count: 0,
    splits_valid: false,
    split_sizes: { train: 0, val: 0, test: 0 },
    zero_leakage_verified: false,
  };

  const cleaned = [];

  for (let idx = 0; idx < records.length; idx++) {
    const item = records[idx];
    const id = item?.id || `row-${idx + 1}`;
    const prompt = String(item?.prompt || item?.instruction || '').trim();
    const response = String(item?.response || item?.output || '').trim();

    if (!prompt || !response || prompt.length < 4 || response.length < 2) {
      stats.rejected_invalid++;
      rejectedRecords.push({ id, reason: 'INVALID_OR_EMPTY_PROMPT_RESPONSE', source: item?.source || null, license: item?.license || null });
      continue;
    }

    let prov = { ok: true, license: item?.license || 'UNSPECIFIED', source: item?.source || 'unknown', source_uri: item?.source_uri || '' };
    if (requireLicenseAndSource) {
      prov = verifyProvenanceAndLicense(item, knownProvenance);
      if (!prov.ok) {
        stats.rejected_unlicensed_or_missing_source++;
        rejectedRecords.push({ id, reason: prov.reason, source: item?.source || null, license: item?.license || null });
        continue;
      }
    }

    const normPrompt = normalizeForDedup(prompt);
    const normResp = normalizeForDedup(response);
    const pairHash = crypto.createHash('sha256').update(`${normPrompt}::${normResp}`).digest('hex');

    if (seenHashes.has(pairHash)) {
      stats.rejected_exact_duplicate++;
      rejectedRecords.push({ id, reason: 'EXACT_DUPLICATE_PAIR', source: prov.source, license: prov.license });
      continue;
    }

    // Check contamination against benchmark prompts AND responses
    const contaminated = normalizedBenchmarks.some((bp) => {
      const pSim = bp.prompt ? computeHybridSimilarity(bp.prompt, normPrompt) : 0;
      const rSim = bp.response ? computeHybridSimilarity(bp.response, normResp) : 0;
      const combinedSim = bp.prompt && bp.response
        ? computeHybridSimilarity(`${bp.prompt} ${bp.response}`, `${normPrompt} ${normResp}`)
        : pSim;
      return pSim >= jaccardContaminationThreshold || rSim >= 0.78 || combinedSim >= jaccardContaminationThreshold;
    });
    if (contaminated) {
      stats.rejected_contaminated++;
      rejectedRecords.push({ id, reason: 'BENCHMARK_CONTAMINATION_DETECTED', source: prov.source, license: prov.license });
      continue;
    }

    if (promptAnswers.has(normPrompt)) {
      const prevResp = promptAnswers.get(normPrompt);
      if (prevResp !== normResp && item?.is_factual === true) {
        stats.rejected_contradiction++;
        rejectedRecords.push({ id, reason: 'FACTUAL_CONTRADICTION', source: prov.source, license: prov.license });
        continue;
      }
    } else {
      promptAnswers.set(normPrompt, normResp);
    }

    seenHashes.add(pairHash);
    byLicense[prov.license] = (byLicense[prov.license] || 0) + 1;
    bySource[prov.source] = (bySource[prov.source] || 0) + 1;

    cleaned.push({
      id: item?.id || pairHash.slice(0, 12),
      explicit_cluster_id: item?.cluster_id ? String(item.cluster_id) : null,
      pair_hash: pairHash,
      prompt,
      response,
      norm_prompt: normPrompt,
      norm_response: normResp,
      norm_combined: `${normPrompt} ${normResp}`.trim(),
      language: item?.language || 'unknown',
      domain: item?.domain || 'general',
      license: prov.license,
      source: prov.source,
      source_uri: prov.source_uri,
    });
  }

  stats.kept_clean = cleaned.length;

  // Union-Find paraphrase + explicit cluster grouping BEFORE splitting
  const parent = cleaned.map((_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const explicitClusterOwner = new Map();
  for (let i = 0; i < cleaned.length; i++) {
    const cid = cleaned[i].explicit_cluster_id;
    if (cid) {
      if (explicitClusterOwner.has(cid)) union(explicitClusterOwner.get(cid), i);
      else explicitClusterOwner.set(cid, i);
    }
  }

  for (let i = 0; i < cleaned.length; i++) {
    for (let j = i + 1; j < cleaned.length; j++) {
      if (find(i) === find(j)) continue;
      const pSim = computeHybridSimilarity(cleaned[i].norm_prompt, cleaned[j].norm_prompt);
      const rSim = computeHybridSimilarity(cleaned[i].norm_response, cleaned[j].norm_response);
      const cSim = computeHybridSimilarity(cleaned[i].norm_combined, cleaned[j].norm_combined);
      if (pSim >= paraphraseClusterThreshold || cSim >= paraphraseClusterThreshold || (pSim >= 0.45 && rSim >= 0.72)) {
        union(i, j);
      }
    }
  }

  const clusterGroups = new Map();
  for (let i = 0; i < cleaned.length; i++) {
    const rootIdx = find(i);
    const groupKey = cleaned[rootIdx].explicit_cluster_id || `auto-${cleaned[rootIdx].pair_hash.slice(0, 10)}`;
    cleaned[i].cluster_id = groupKey;
    if (!clusterGroups.has(rootIdx)) clusterGroups.set(rootIdx, []);
    clusterGroups.get(rootIdx).push(cleaned[i]);
  }

  // Deterministic reproducible shuffle using seeded PRNG
  const rng = mulberry32(seed);
  const orderedClusters = Array.from(clusterGroups.values())
    .sort((a, b) => a[0].pair_hash.localeCompare(b[0].pair_hash));

  for (let i = orderedClusters.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [orderedClusters[i], orderedClusters[j]] = [orderedClusters[j], orderedClusters[i]];
  }

  stats.clusters_count = orderedClusters.length;

  let trainEnd = 0;
  let valEnd = 0;
  if (orderedClusters.length >= 3) {
    trainEnd = Math.max(1, Math.min(orderedClusters.length - 2, Math.round(orderedClusters.length * trainRatio)));
    valEnd = Math.max(trainEnd + 1, Math.min(orderedClusters.length - 1, trainEnd + Math.max(1, Math.round(orderedClusters.length * valRatio))));
  } else {
    trainEnd = orderedClusters.length;
    valEnd = orderedClusters.length;
  }

  const stripInternal = ({ norm_prompt, norm_response, norm_combined, explicit_cluster_id, pair_hash, ...rest }) => rest;
  const trainRaw = orderedClusters.slice(0, trainEnd).flat();
  const valRaw = orderedClusters.slice(trainEnd, valEnd).flat();
  const testRaw = orderedClusters.slice(valEnd).flat();

  const train = trainRaw.map(stripInternal);
  const val = valRaw.map(stripInternal);
  const test = testRaw.map(stripInternal);

  stats.split_sizes = { train: train.length, val: val.length, test: test.length };
  stats.splits_valid = train.length > 0 && val.length > 0 && test.length > 0;

  // Pairwise cross-split leakage audit (cluster + exact hash + prompt/response paraphrase similarity)
  const leakagePairs = [];
  const checkSplitPair = (nameA, arrA, nameB, arrB) => {
    for (const a of arrA) {
      for (const b of arrB) {
        if (a.cluster_id === b.cluster_id || a.pair_hash === b.pair_hash) {
          leakagePairs.push({ splits: `${nameA}<->${nameB}`, a: a.id, b: b.id, reason: 'CLUSTER_OR_HASH_OVERLAP' });
          continue;
        }
        const pSim = computeHybridSimilarity(a.norm_prompt, b.norm_prompt);
        const rSim = computeHybridSimilarity(a.norm_response, b.norm_response);
        const cSim = computeHybridSimilarity(a.norm_combined, b.norm_combined);
        if (pSim >= paraphraseClusterThreshold || cSim >= paraphraseClusterThreshold || (pSim >= 0.45 && rSim >= 0.72)) {
          leakagePairs.push({
            splits: `${nameA}<->${nameB}`,
            a: a.id,
            b: b.id,
            reason: 'PARAPHRASE_OR_RESPONSE_SIMILARITY',
            prompt_sim: Number(pSim.toFixed(3)),
            response_sim: Number(rSim.toFixed(3)),
          });
        }
      }
    }
  };

  checkSplitPair('train', trainRaw, 'val', valRaw);
  checkSplitPair('train', trainRaw, 'test', testRaw);
  checkSplitPair('val', valRaw, 'test', testRaw);

  stats.cross_split_leakage_count = leakagePairs.length;

  const splitsOk = requireNonEmptySplits ? stats.splits_valid : train.length > 0;
  stats.zero_leakage_verified = splitsOk && leakagePairs.length === 0;
  if (requireNonEmptySplits && !stats.splits_valid) {
    stats.rejection_reason = 'EMPTY_OR_INSUFFICIENT_SPLITS (train, val, and test must all be non-empty)';
  }

  return {
    stats,
    splits: { train, val, test },
    audit_report: {
      seed,
      accepted_count: cleaned.length,
      rejected_count: rejectedRecords.length,
      rejected_records: rejectedRecords,
      by_license: byLicense,
      by_source: bySource,
      leakage_pairs: leakagePairs,
      splits_valid: stats.splits_valid,
      zero_leakage_verified: stats.zero_leakage_verified,
    },
  };
}

export function loadAllBenchmarkPrompts() {
  const prompts = [];
  const rootDir = path.resolve(__dirname, '..');
  const tcPath = path.join(rootDir, 'tests/test_cases.json');
  if (fs.existsSync(tcPath)) {
    const tc = JSON.parse(fs.readFileSync(tcPath, 'utf8'));
    for (const c of tc.cases || []) {
      if (c.prompt) prompts.push(c.prompt);
      if (Array.isArray(c.turns)) prompts.push(...c.turns);
    }
  }
  const ndPath = path.join(rootDir, 'tests/natural_dialogue/scenarios.json');
  if (fs.existsSync(ndPath)) {
    const nd = JSON.parse(fs.readFileSync(ndPath, 'utf8'));
    for (const sc of nd.scenarios || []) {
      if (Array.isArray(sc.turns)) prompts.push(...sc.turns);
    }
  }
  const oosPath = path.join(rootDir, 'tests/dialects/out_of_sample_suite.json');
  if (fs.existsSync(oosPath)) {
    const oos = JSON.parse(fs.readFileSync(oosPath, 'utf8'));
    for (const item of oos.cases || []) {
      if (item.prompt) prompts.push(item.prompt);
    }
  }
  return prompts;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const inputFile = process.argv[2];
  const outDir = process.argv[3] || './training/out';
  if (!inputFile || !fs.existsSync(inputFile)) {
    console.error('Usage: node training/prepare_dataset.mjs <input.jsonl> [out_dir]');
    process.exit(1);
  }

  const lines = fs.readFileSync(inputFile, 'utf8').split('\n').filter(Boolean);
  const records = lines.map((l) => JSON.parse(l));
  const benchmarkPrompts = loadAllBenchmarkPrompts();
  const result = cleanAndSplitDataset(records, benchmarkPrompts);

  if (!result.stats.splits_valid || !result.stats.zero_leakage_verified) {
    console.error('DATASET_PREP_REJECTED:', JSON.stringify(result.audit_report, null, 2));
    process.exit(2);
  }

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'train.jsonl'), result.splits.train.map((x) => JSON.stringify(x)).join('\n'));
  fs.writeFileSync(path.join(outDir, 'val.jsonl'), result.splits.val.map((x) => JSON.stringify(x)).join('\n'));
  fs.writeFileSync(path.join(outDir, 'test.jsonl'), result.splits.test.map((x) => JSON.stringify(x)).join('\n'));
  fs.writeFileSync(path.join(outDir, 'dataset_audit_report.json'), JSON.stringify(result.audit_report, null, 2));
  console.log(JSON.stringify(result.stats, null, 2));
}
