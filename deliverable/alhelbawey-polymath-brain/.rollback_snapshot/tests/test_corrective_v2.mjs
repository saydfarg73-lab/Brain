#!/usr/bin/env node
/**
 * Corrective Engineering V2 Verification Suite (tests/test_corrective_v2.mjs)
 * Reproducibly verifies every non-GPU cognitive & security guarantee:
 *   1. Non-destructive Arabic normalization (raw_text immutable; no corrupted words like "ملفي" or "ما")
 *   2. Independent out-of-sample dialect classification
 *   3. Knowledge base separation (PRIMARY_TEXT vs COMMENTARY + version + SHA-256)
 *   4. 5-Stage Multi-Step Reasoning Verifiers across Law, Engineering, Economics, Medicine, Natural Sciences, Math, Technology, Translation
 *   5. Dataset license allowlist + source provenance + group-aware zero-leakage split
 *   6. Strict 4-stage GGUF weight verifier negative tests (rejects dummy, invalid magic, zero-tensor, bad SHA-256)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { DialectIntelligence } from '../brain/dialect_intelligence.mjs';
import { KnowledgeRetrieval, RECORD_TYPES } from '../brain/knowledge_retrieval.mjs';
import { buildReasoningPlan } from '../brain/reasoning_engine.mjs';
import { routeDiscipline } from '../brain/multidisciplinary.mjs';
import { cleanAndSplitDataset } from '../training/prepare_dataset.mjs';
import { verifyGgufFile } from '../weights/verify_weights.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runCorrectiveV2Suite({ writeResults = true } = {}) {
  const results = [];
  const dialects = new DialectIntelligence();
  const kb = new KnowledgeRetrieval();

  // 1. Non-destructive normalization & Out-of-Sample suite
  const oos = JSON.parse(fs.readFileSync(path.join(__dirname, 'dialects/out_of_sample_suite.json'), 'utf8'));
  let oosPass = 0;
  const oosDetails = [];
  for (const c of oos.cases) {
    const res = dialects.analyze(c.prompt);
    let ok = true;
    if (res.raw_text !== c.prompt) ok = false;
    if (c.must_contain_in_ortho_key) {
      for (const s of c.must_contain_in_ortho_key) {
        if (!res.orthographic_search_key.includes(s)) ok = false;
      }
    }
    if (c.must_not_corrupt) {
      for (const bad of c.must_not_corrupt) {
        if (res.orthographic_search_key.includes(bad) || res.normalized_meaning_hint.includes(bad)) ok = false;
      }
    }
    if (c.expected_dialect && res.primary_code !== c.expected_dialect) ok = false;
    if (c.expect_code_switching && !res.code_switching) ok = false;
    if (ok) oosPass++;
    oosDetails.push({ id: c.id, ok, detected: res.primary_code, ortho: res.orthographic_search_key });
  }
  results.push({
    id: 'V2-NORM-OOS-01',
    name: 'Non-Destructive Normalization & Out-of-Sample Dialects',
    status: oosPass === oos.cases.length ? 'PASS' : 'FAIL',
    passed: oosPass === oos.cases.length,
    score: `${oosPass}/${oos.cases.length}`,
    details: oosDetails,
  });

  // 2. Knowledge base strict PRIMARY_TEXT vs COMMENTARY separation
  const kbStats = kb.getStats();
  const primaryOnly = kb.search('القانون المدني المادة 147', { recordType: RECORD_TYPES.PRIMARY_TEXT });
  const commentaryOnly = kb.search('مراجعة العقود الأهلية الاختصاص', { recordType: RECORD_TYPES.COMMENTARY });
  const kbPass =
    kbStats.primary_count >= 6 &&
    kbStats.commentary_count >= 2 &&
    primaryOnly.length > 0 &&
    primaryOnly.every((x) => x.record_type === 'PRIMARY_TEXT' && x.version && x.content_sha256?.length === 64) &&
    commentaryOnly.length > 0 &&
    commentaryOnly.every((x) => x.record_type === 'COMMENTARY' && x.version && x.content_sha256?.length === 64);

  results.push({
    id: 'V2-KB-SEPARATION-02',
    name: 'Primary Text vs Commentary Separation + Versioning + SHA-256',
    status: kbPass ? 'PASS' : 'FAIL',
    passed: kbPass,
    details: { kbStats, primary_ids: primaryOnly.map((x) => x.id), commentary_ids: commentaryOnly.map((x) => x.id) },
  });

  // 3. 5-Stage Reasoning Engine across disciplines
  const mathQuad = buildReasoningPlan({
    query: 'احسب جذور المعادلة 1x^2 - 5x + 6 = 0',
    domain: 'mathematics',
    dialogueState: { resolved_slots: {} },
    retrievalHits: [],
    memoryHits: [],
  });
  const engOhm = buildReasoningPlan({
    query: 'في دائرة كهربائية جهد 24 فولت ومقاومة 6 أوم، احسب التيار والقدرة',
    domain: 'engineering',
    dialogueState: { resolved_slots: {} },
    retrievalHits: [],
    memoryHits: [],
  });
  const econFv = buildReasoningPlan({
    query: 'استثمار 10000 بعائد 10% لمدة 2 سنة',
    domain: 'economics',
    dialogueState: { resolved_slots: {} },
    retrievalHits: [],
    memoryHits: [],
  });
  const sciThermo = buildReasoningPlan({
    query: 'احسب ΔU إذا Q = 500 J و W = 200 J في الديناميكا الحرارية',
    domain: 'natural_sciences',
    dialogueState: { resolved_slots: {} },
    retrievalHits: [],
    memoryHits: [],
  });
  const medRedFlag = buildReasoningPlan({
    query: 'عندي ألم الصدر وضيق التنفس الشديد',
    domain: 'medicine',
    dialogueState: { resolved_slots: {} },
    retrievalHits: [],
    memoryHits: [],
  });
  const transRoute = routeDiscipline('ترجم هذا النص القانوني إلى الإنجليزية');

  const reasoningPass =
    mathQuad.stages.length === 5 &&
    Array.isArray(mathQuad.deterministic_math.result) &&
    mathQuad.deterministic_math.result[0] === 3 &&
    mathQuad.deterministic_math.result[1] === 2 &&
    engOhm.domain_verifier.result?.I_amperes === 4 &&
    engOhm.domain_verifier.result?.P_watts === 96 &&
    econFv.domain_verifier.result?.future_value === 12100 &&
    sciThermo.domain_verifier.result?.delta_U_joules === 300 &&
    medRedFlag.domain_verifier.red_flag_detected === true &&
    transRoute.id === 'translation';

  results.push({
    id: 'V2-REASONING-5STAGE-03',
    name: '5-Stage Reasoning & Deterministic Domain Verifiers (Math/Eng/Econ/Sci/Med/Trans)',
    status: reasoningPass ? 'PASS' : 'FAIL',
    passed: reasoningPass,
    details: {
      quad: mathQuad.deterministic_math.result,
      ohm: engOhm.domain_verifier.result,
      econ: econFv.domain_verifier.result,
      thermo: sciThermo.domain_verifier.result,
      med_red_flag: medRedFlag.domain_verifier.red_flag_detected,
      trans_route: transRoute.id,
    },
  });

  // 4. Dataset License Gate + Cluster-Aware Zero-Leakage Split
  const datasetSamples = [
    { cluster_id: 'c1', prompt: 'ما هي أركان العقد الصحيح؟', response: 'التراضي والمحل والسبب.', license: 'Apache-2.0', source: 'Project Authored' },
    { cluster_id: 'c1', prompt: 'ما أركان العقد؟', response: 'التراضي والمحل والسبب القانوني.', license: 'Apache-2.0', source: 'Project Authored' },
    { cluster_id: 'c2', prompt: 'كيف يحسب قانون أوم؟', response: 'V = I * R.', license: 'MIT', source: 'IEEE Open' },
    { cluster_id: 'c3', prompt: 'ما هو صافي القيمة الحالية؟', response: 'مجموع التدفقات المخصومة.', license: 'CC-BY-4.0', source: 'OpenStax' },
    { cluster_id: 'c4', prompt: 'بيانات بلا ترخيص', response: 'يجب رفضها.', license: 'UNSPECIFIED', source: 'unknown' },
    { cluster_id: 'c5', prompt: oos.cases[1].prompt, response: 'تسرب اختبار', license: 'MIT', source: 'Project Authored' },
  ];
  const splitRes = cleanAndSplitDataset(datasetSamples, [oos.cases[1].prompt], { trainRatio: 0.5, valRatio: 0.25 });
  const dataPass =
    splitRes.stats.rejected_unlicensed_or_missing_source === 1 &&
    splitRes.stats.rejected_contaminated === 1 &&
    splitRes.stats.kept_clean === 4 &&
    splitRes.stats.zero_leakage_verified === true;

  results.push({
    id: 'V2-DATASET-LEAKAGE-LICENSE-04',
    name: 'Dataset License Allowlist & Cluster Zero-Leakage Gate',
    status: dataPass ? 'PASS' : 'FAIL',
    passed: dataPass,
    details: splitRes.stats,
  });

  // 5. Weight Verifier Negative Rejection Tests
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alhelbawey-wv-'));
  let weightPass = false;
  let weightChecks = {};
  try {
    const dummyPath = path.join(tmpDir, 'dummy.gguf');
    fs.writeFileSync(dummyPath, 'GGUF_TINY_FAKE');
    const rDummy = await verifyGgufFile(dummyPath);

    const badMagicPath = path.join(tmpDir, 'badmagic.gguf');
    fs.writeFileSync(badMagicPath, Buffer.alloc(300 * 1024, 0x41));
    const rMagic = await verifyGgufFile(badMagicPath, { isLora: true });

    const zeroTensorPath = path.join(tmpDir, 'zerotensor.gguf');
    const bufZero = Buffer.alloc(300 * 1024, 0);
    bufZero.write('GGUF', 0, 'ascii');
    bufZero.writeUInt32LE(3, 4);
    bufZero.writeBigUInt64LE(0n, 8);
    fs.writeFileSync(zeroTensorPath, bufZero);
    const rZero = await verifyGgufFile(zeroTensorPath, { isLora: true });

    const validHeaderBadHash = path.join(tmpDir, 'badhash.gguf');
    const bufOk = Buffer.alloc(300 * 1024, 0);
    bufOk.write('GGUF', 0, 'ascii');
    bufOk.writeUInt32LE(3, 4);
    bufOk.writeBigUInt64LE(12n, 8);
    fs.writeFileSync(validHeaderBadHash, bufOk);
    const rHash = await verifyGgufFile(validHeaderBadHash, {
      isLora: true,
      expectedSha256: '0000000000000000000000000000000000000000000000000000000000000000',
    });

    weightChecks = {
      dummy_rejected: rDummy.ok === false && rDummy.status === 'REJECTED_PLACEHOLDER_OR_TRUNCATED',
      bad_magic_rejected: rMagic.ok === false && rMagic.status === 'REJECTED_INVALID_MAGIC',
      zero_tensor_rejected: rZero.ok === false && rZero.status === 'REJECTED_ZERO_TENSORS',
      sha_mismatch_rejected: rHash.ok === false && rHash.status === 'REJECTED_SHA256_MISMATCH',
    };
    weightPass = Object.values(weightChecks).every(Boolean);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  results.push({
    id: 'V2-WEIGHT-VERIFIER-NEGATIVE-05',
    name: 'Strict 4-Stage Weight Verifier Rejects Fake/Corrupt/Mismatched GGUF',
    status: weightPass ? 'PASS' : 'FAIL',
    passed: weightPass,
    details: weightChecks,
  });

  const summary = {
    executed_at: new Date().toISOString(),
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    failed: results.filter((r) => !r.passed).length,
  };

  const report = { summary, results };
  if (writeResults) {
    fs.writeFileSync(path.join(__dirname, 'V2_VERIFICATION_RESULTS.json'), JSON.stringify(report, null, 2));
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCorrectiveV2Suite({ writeResults: true })
    .then((rep) => {
      console.log(JSON.stringify(rep.summary, null, 2));
      if (rep.summary.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
