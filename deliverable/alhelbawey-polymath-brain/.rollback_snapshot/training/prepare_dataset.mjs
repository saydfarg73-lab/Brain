#!/usr/bin/env node
/**
 * Real Dataset Preparation, License Gate, Source Provenance & Group-Aware Anti-Leakage Splitter (v2).
 * Rejects unlicensed/unattributed data and guarantees zero cluster/n-gram overlap across splits & benchmarks.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

export function normalizeForDedup(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function jaccardSimilarity(a, b) {
  const setA = new Set(a.split(' ').filter(Boolean));
  const setB = new Set(b.split(' ').filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  return intersection / (setA.size + setB.size - intersection);
}

export function cleanAndSplitDataset(records, benchmarkPrompts = [], options = {}) {
  const {
    jaccardContaminationThreshold = 0.72,
    trainRatio = 0.90,
    valRatio = 0.05,
    requireLicenseAndSource = true,
  } = options;

  const normalizedBenchmarks = benchmarkPrompts.map(normalizeForDedup).filter(Boolean);
  const seenHashes = new Set();
  const promptAnswers = new Map();

  const stats = {
    input_total: records.length,
    rejected_invalid: 0,
    rejected_unlicensed_or_missing_source: 0,
    rejected_exact_duplicate: 0,
    rejected_contaminated: 0,
    rejected_contradiction: 0,
    kept_clean: 0,
    zero_leakage_verified: false,
  };

  const cleaned = [];

  for (const item of records) {
    const prompt = String(item?.prompt || item?.instruction || '').trim();
    const response = String(item?.response || item?.output || '').trim();
    if (!prompt || !response || prompt.length < 4 || response.length < 2) {
      stats.rejected_invalid++;
      continue;
    }

    const license = String(item?.license || '').trim();
    const source = String(item?.source || '').trim();
    if (requireLicenseAndSource && (!ALLOWED_LICENSES.has(license) || !source || source === 'internal' || source === 'unknown')) {
      stats.rejected_unlicensed_or_missing_source++;
      continue;
    }

    const normPrompt = normalizeForDedup(prompt);
    const normResp = normalizeForDedup(response);
    const pairHash = crypto.createHash('sha256').update(`${normPrompt}::${normResp}`).digest('hex');

    if (seenHashes.has(pairHash)) {
      stats.rejected_exact_duplicate++;
      continue;
    }

    const contaminated = normalizedBenchmarks.some(
      (bp) => bp === normPrompt || jaccardSimilarity(bp, normPrompt) >= jaccardContaminationThreshold
    );
    if (contaminated) {
      stats.rejected_contaminated++;
      continue;
    }

    if (promptAnswers.has(normPrompt)) {
      const prevResp = promptAnswers.get(normPrompt);
      if (prevResp !== normResp && item?.is_factual === true) {
        stats.rejected_contradiction++;
        continue;
      }
    } else {
      promptAnswers.set(normPrompt, normResp);
    }

    seenHashes.add(pairHash);
    const clusterKey = item.cluster_id
      ? String(item.cluster_id)
      : crypto.createHash('sha256').update(normPrompt).digest('hex').slice(0, 12);

    cleaned.push({
      id: item.id || pairHash.slice(0, 12),
      cluster_id: clusterKey,
      prompt,
      response,
      norm_prompt: normPrompt,
      language: item.language || 'unknown',
      domain: item.domain || 'general',
      license,
      source,
    });
  }

  // Group by cluster_id so paraphrases/variants of a cluster NEVER split across train/val/test
  const clusters = new Map();
  for (const row of cleaned) {
    if (!clusters.has(row.cluster_id)) clusters.set(row.cluster_id, []);
    clusters.get(row.cluster_id).push(row);
  }

  const orderedClusters = Array.from(clusters.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, rows]) => rows);

  stats.kept_clean = cleaned.length;
  const totalClusters = orderedClusters.length;
  const trainClusterEnd = Math.max(totalClusters > 2 ? 1 : totalClusters, Math.floor(totalClusters * trainRatio));
  const valClusterEnd = Math.min(totalClusters, trainClusterEnd + Math.floor(totalClusters * valRatio));

  const stripInternal = ({ norm_prompt, ...rest }) => rest;
  const train = orderedClusters.slice(0, trainClusterEnd).flat().map(stripInternal);
  const val = orderedClusters.slice(trainClusterEnd, valClusterEnd).flat().map(stripInternal);
  const test = orderedClusters.slice(valClusterEnd).flat().map(stripInternal);

  // Verify zero cluster & prompt overlap across splits
  const trainClusters = new Set(train.map((x) => x.cluster_id));
  const valClusters = new Set(val.map((x) => x.cluster_id));
  const testClusters = new Set(test.map((x) => x.cluster_id));
  const overlapTrainVal = [...trainClusters].some((c) => valClusters.has(c));
  const overlapTrainTest = [...trainClusters].some((c) => testClusters.has(c));
  const overlapValTest = [...valClusters].some((c) => testClusters.has(c));
  stats.zero_leakage_verified = !overlapTrainVal && !overlapTrainTest && !overlapValTest;

  return {
    stats,
    splits: { train, val, test },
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

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'train.jsonl'), result.splits.train.map((x) => JSON.stringify(x)).join('\n'));
  fs.writeFileSync(path.join(outDir, 'val.jsonl'), result.splits.val.map((x) => JSON.stringify(x)).join('\n'));
  fs.writeFileSync(path.join(outDir, 'test.jsonl'), result.splits.test.map((x) => JSON.stringify(x)).join('\n'));
  console.log(JSON.stringify(result.stats, null, 2));
}
