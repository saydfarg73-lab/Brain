#!/usr/bin/env node
/**
 * Exhaustive Unit & Integration Verification Suite (tests/test_corrective_v2.mjs — v2.1)
 * Verifies every single corrective engineering requirement with real assertions & negative tests.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DialectIntelligence } from '../brain/dialect_intelligence.mjs';
import { KnowledgeRetrieval, RECORD_TYPES } from '../brain/knowledge_retrieval.mjs';
import {
  buildReasoningPlan,
  finalizeReasoningWithAudit,
  evaluateSafeArithmeticDetailed,
  extractAndSolveMath,
  calculateNPV,
  calculateIRR,
  calculateCompoundFV,
  runDomainVerifier,
} from '../brain/reasoning_engine.mjs';
import { routeDiscipline } from '../brain/multidisciplinary.mjs';
import { cleanAndSplitDataset } from '../training/prepare_dataset.mjs';
import { verifyGgufFile } from '../weights/verify_weights.mjs';
import { AlhelbaweyPolymathBrain } from '../brain/index.mjs';
import { evaluateVarietyMetrics } from '../brain/language_quality_evaluator.mjs';
import { estimateMemoryProfile } from '../inference/context_budget.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export async function runCorrectiveV2Suite({ writeResults = true } = {}) {
  const results = [];
  const dialects = new DialectIntelligence();
  const kb = new KnowledgeRetrieval();

  // 1. Non-destructive normalization + Out-of-Sample + Amazigh/Tamazight & Multi-script Code-Switching + UNVERIFIED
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
    oosDetails.push({ id: c.id, ok, detected: res.primary_code });
  }
  const berMag = dialects.analyze('واش كاين شي clause de résiliation في الدارجة و Tamazight ⵜⴰⵎⴰⵣⵉⵖⵜ or English review?');
  const untestedSwahili = dialects.analyze('Habari yako rafiki, tafadhali kagua mkataba huu wa kisheria.');
  const multiAxes = evaluateVarietyMetrics({
    code: 'ar-MA',
    comprehensionPassed: 30,
    comprehensionTotal: 30,
    idiomPassed: 10,
    idiomTotal: 10,
    dialogueContinuityPassed: 10,
    dialogueContinuityTotal: 10,
    toneAdaptPassed: 30,
    toneAdaptTotal: 30,
    unknownAdmissionPassed: 1,
    unknownAdmissionTotal: 1,
    liveLlmExecuted: false,
  });

  const test1Pass =
    oosPass === oos.cases.length &&
    berMag.primary_code === 'ar-MA' &&
    berMag.code_switching === true &&
    berMag.secondary_languages.includes('fr') &&
    berMag.secondary_languages.includes('ber') &&
    berMag.secondary_languages.includes('en') &&
    untestedSwahili.primary_code === 'unknown' &&
    multiAxes.certification_status === 'UNVERIFIED' &&
    multiAxes.mastery_certified === false &&
    multiAxes.independent_axes.answer_accuracy.status === 'UNVERIFIED' &&
    multiAxes.independent_axes.translation_quality.status === 'UNVERIFIED';

  results.push({
    id: 'V2-NORM-OOS-MULTISCRIPT-01',
    name: 'Non-Destructive Normalization, Amazigh/Darija/FR/EN Code-Switching, UNVERIFIED Untested & 4-Axis Eval',
    status: test1Pass ? 'PASS' : 'FAIL',
    passed: test1Pass,
    score: `${oosPass}/${oos.cases.length}`,
    details: {
      oos_score: `${oosPass}/${oos.cases.length}`,
      maghrebi_quad_switch: berMag.secondary_languages,
      untested_lang_code: untestedSwahili.primary_code,
      offline_cert_status: multiAxes.certification_status,
    },
  });

  // 2. Knowledge Base: Art. 163 verbatim only + Commentary separated + Independent SHA-256 tamper rejection + No Art. 163 over-retrieval
  const art163 = kb.primarySources.find((d) => d.id === 'egy-civil-163');
  const art163Comm = kb.commentaries.find((d) => d.id === 'egy-civil-163-commentary');
  const art147Search = kb.search('اذكرلي نص المادة 147 من القانون المدني المصري', { domain: 'law', jurisdiction: 'Egypt', limit: 3 });

  // Negative SHA-256 tamper test (even if caller sets verified: true, tamper MUST fail!)
  const tamperedDoc = { ...art163, verified: true, content: `${art163.content} نص معدل مضاف` };
  const tamperCheck = kb.verifyDocumentIntegrity(tamperedDoc);
  const validCheck = kb.verifyDocumentIntegrity(art163);

  const kbPass =
    art163.content === 'كل خطأ سبب ضررًا للغير يلزم من ارتكبه بالتعويض.' &&
    !art163.content.includes('أركان المسؤولية التقصيرية ثلاثة') &&
    art163Comm?.record_type === RECORD_TYPES.COMMENTARY &&
    art163Comm?.parent_primary_ids.includes('egy-civil-163') &&
    validCheck.ok === true &&
    tamperCheck.ok === false &&
    tamperCheck.integrity_status === 'SHA256_MISMATCH_OR_TAMPERED' &&
    art147Search.some((d) => d.id === 'egy-civil-147') &&
    !art147Search.some((d) => d.id === 'egy-civil-163');

  results.push({
    id: 'V2-KB-SEPARATION-SHA256-02',
    name: 'Art. 163 Verbatim Separation, Independent SHA-256 Tamper Rejection & Anti-Over-Retrieval',
    status: kbPass ? 'PASS' : 'FAIL',
    passed: kbPass,
    details: {
      art163_clean: art163.content,
      valid_sha_status: validCheck.integrity_status,
      tamper_rejected_status: tamperCheck.integrity_status,
      art147_hits: art147Search.map((x) => x.id),
    },
  });

  // 3. Executable 5-Stage Reasoning Order & Real Stage 5 Post-Generation Audit
  const prePlan = buildReasoningPlan({
    query: 'حل المعادلة 3x + 12 = 39',
    domain: 'mathematics',
    dialogueState: { resolved_slots: {} },
    retrievalHits: [],
    memoryHits: [],
  });
  const stage5BeforeState = prePlan.stages[4].execution_state;
  const stage5BeforeStatus = prePlan.stages[4].status;
  const auditedClean = finalizeReasoningWithAudit(prePlan, {
    draftResponse: 'الحل المؤكد للمعادلة هو x = 9.',
    query: 'حل المعادلة 3x + 12 = 39',
    domain: 'mathematics',
    retrievalHits: [],
  });
  const auditedHallucinated = finalizeReasoningWithAudit(prePlan, {
    draftResponse: 'وفق المادة 999 فإن النتيجة هي 42.',
    query: 'حل المعادلة 3x + 12 = 39',
    domain: 'law',
    retrievalHits: [],
  });

  const reasoningOrderPass =
    stage5BeforeState === 'PENDING_POST_GENERATION_AUDIT' &&
    stage5BeforeStatus === 'BLOCKED' &&
    JSON.stringify(prePlan.execution_order) === '[1,2,3,4]' &&
    auditedClean.stages[4].execution_state === 'EXECUTED' &&
    auditedClean.stages[4].status === 'PASS' &&
    auditedClean.stages[4].executed === true &&
    auditedClean.post_generation_audit.input_sha256?.length === 64 &&
    auditedClean.post_generation_audit.output_sha256?.length === 64 &&
    auditedClean.post_generation_audit.sha256_verification?.verified === true &&
    JSON.stringify(auditedClean.execution_order) === '[1,2,3,4,5]' &&
    auditedClean.post_generation_audit.audit_passed === true &&
    auditedHallucinated.post_generation_audit.audit_passed === false &&
    auditedHallucinated.post_generation_audit.violations.some((v) => v.type === 'UNVERIFIED_ARTICLE_IN_DRAFT') &&
    auditedHallucinated.post_generation_audit.violations.some((v) => v.type === 'MISSING_OR_MISMATCHED_DETERMINISTIC_RESULT');

  results.push({
    id: 'V2-REASONING-5STAGE-AUDIT-03',
    name: 'Real 5-Stage Execution Order & Stage 5 Post-Generation Audit on Actual Drafts',
    status: reasoningOrderPass ? 'PASS' : 'FAIL',
    passed: reasoningOrderPass,
    details: {
      stage5_before_draft: `${stage5BeforeState}:${stage5BeforeStatus}`,
      stage5_after_draft: `${auditedClean.stages[4].execution_state}:${auditedClean.stages[4].status}`,
      sha256_verified: auditedClean.post_generation_audit.sha256_verification?.verified,
      execution_order: auditedClean.execution_order,
      hallucination_caught_violations: auditedHallucinated.post_generation_audit.violations.map((v) => v.type),
    },
  });

  // 4. Multidisciplinary Verification (Economics NPV/IRR/FV, Math/Eng Edge Cases, Medicine Triage, Law Jurisdiction, Tech Params)
  const npvPos = calculateNPV({ discountRate: 0.1, initialInvestment: 1000, cashFlows: [500, 500, 500] });
  const npvZeroRate = calculateNPV({ discountRate: 0, initialInvestment: 1000, cashFlows: [400, -100, 900] });
  const npvInvalidRate = calculateNPV({ discountRate: -1, initialInvestment: 1000, cashFlows: [500] });
  const irrValid = calculateIRR({ cashFlows: [-1000, 400, 500, 600] });
  const irrNoSign = calculateIRR({ cashFlows: [100, 200, 300] });
  const fvCheck = calculateCompoundFV({ principal: 10000, rate: 0.1, years: 2 });

  const powNeg = evaluateSafeArithmeticDetailed('-2^2');
  const powParen = evaluateSafeArithmeticDetailed('(-2)^2');
  const divZero = extractAndSolveMath('احسب 10 / 0');
  const linearContra = extractAndSolveMath('حل 0x + 5 = 3');

  const engValid = runDomainVerifier({ query: 'جهد 24 فولت ومقاومة 6 أوم', domain: 'engineering', retrievalHits: [] });
  const engZeroI = runDomainVerifier({ query: 'جهد 12 فولت وتيار 0 أمبير', domain: 'engineering', retrievalHits: [] });
  const engContradict = runDomainVerifier({ query: 'جهد 12 فولت وتيار 2 أمبير ومقاومة 10 أوم', domain: 'engineering', retrievalHits: [] });
  const engShort = runDomainVerifier({ query: 'جهد 12 فولت ومقاومة 0 أوم', domain: 'engineering', retrievalHits: [] });

  const medEmergency = runDomainVerifier({ query: 'أشعر بـ ألم الصدر وضيق التنفس', domain: 'medicine', retrievalHits: [] });

  const lawMismatchJur = runDomainVerifier({
    query: 'المادة 147',
    domain: 'law',
    dialogueState: { resolved_slots: { jurisdiction: 'Saudi Arabia' } },
    retrievalHits: kb.search('المادة 147', { domain: 'law', jurisdiction: 'Saudi Arabia' }),
    knowledgeBase: kb,
  });
  const lawMatchJur = runDomainVerifier({
    query: 'المادة 147',
    domain: 'law',
    dialogueState: { resolved_slots: { jurisdiction: 'Egypt' } },
    retrievalHits: kb.search('المادة 147', { domain: 'law', jurisdiction: 'Egypt' }),
    knowledgeBase: kb,
  });

  const mem17 = estimateMemoryProfile({ modelProfile: 'Qwen3-1.7B-Q8_0', contextTokens: 8192, kvCacheType: 'q8_0', deviceRamGb: 4.0 });
  const memUnknown = estimateMemoryProfile({ modelProfile: 'MysteryModel-70B', contextTokens: 8192 });
  const transRoute = routeDiscipline('ترجم هذا النص القانوني إلى الإنجليزية');

  const multiDomainPass =
    npvPos.verified === true &&
    Math.abs(npvPos.result.npv - 243.426) < 0.05 &&
    npvZeroRate.verified === true &&
    npvZeroRate.result.npv === 200 &&
    npvInvalidRate.verified === false &&
    irrValid.verified === true &&
    Math.abs(irrValid.result.irr_pct - 21.65) < 0.2 &&
    irrNoSign.verified === false &&
    fvCheck.verified === true &&
    fvCheck.metric === 'FV' &&
    fvCheck.result.future_value === 12100 &&
    powNeg.ok === true &&
    powNeg.value === -4 &&
    powParen.ok === true &&
    powParen.value === 4 &&
    divZero.detected === true &&
    divZero.verified === false &&
    linearContra.verified === false &&
    engValid.verified === true &&
    engValid.result.I_amperes === 4 &&
    engZeroI.verified === false &&
    engContradict.verified === false &&
    engShort.verified === false &&
    medEmergency.verified === false &&
    medEmergency.diagnostic_verified === false &&
    medEmergency.red_flag_detected === true &&
    lawMismatchJur.verified === false &&
    lawMismatchJur.unverified_gaps.length > 0 &&
    lawMatchJur.verified === true &&
    mem17.verified === true &&
    mem17.model === 'Qwen3-1.7B-Q8_0' &&
    memUnknown.verified === false &&
    transRoute.id === 'translation';

  results.push({
    id: 'V2-MULTIDISCIPLINE-EDGE-CASES-04',
    name: 'Economics NPV/IRR/FV, Math (-2^2=-4, 1/0), Eng Contradictions, Med Triage-Only, Law Jurisdiction & Tech Params',
    status: multiDomainPass ? 'PASS' : 'FAIL',
    passed: multiDomainPass,
    details: {
      npv: npvPos.result?.npv,
      irr_pct: irrValid.result?.irr_pct,
      neg_power: powNeg.value,
      paren_power: powParen.value,
      div_zero_verified: divZero.verified,
      eng_contradict_err: engContradict.error,
      med_verified: medEmergency.verified,
      law_mismatch_verified: lawMismatchJur.verified,
      law_match_verified: lawMatchJur.verified,
      tech_17b_ram_gb: mem17.estimated_total_ram_gb,
      unknown_model_verified: memUnknown.verified,
    },
  });

  // 5. Dataset Provenance Gate + Auto-Clustering Paraphrases + Response Similarity + Seeded Split + Empty Reject
  const dsSamples = [
    { id: 'd1', prompt: 'ما هي أركان العقد في القانون المدني؟', response: 'التراضي والمحل والسبب القانوني السليم.', license: 'Apache-2.0', source: 'EurLex Open', source_uri: 'https://eur-lex.europa.eu/' },
    // Paraphrase of d1 WITHOUT explicit cluster_id -> MUST auto-cluster together!
    { id: 'd2', prompt: 'اشرح لي أركان العقد في القانون المدني؟', response: 'التراضي والمحل والسبب القانوني السليم.', license: 'Apache-2.0', source: 'EurLex Open', source_uri: 'https://eur-lex.europa.eu/' },
    { id: 'd3', prompt: 'كيف يحسب قانون أوم للتيار؟', response: 'I = V / R.', license: 'MIT', source: 'IEEE Open', source_uri: 'https://huggingface.co/datasets/openai/gsm8k' },
    { id: 'd4', prompt: 'احسب صافي القيمة الحالية للتدفقات النقدية.', response: 'يخصم كل تدفق بمعدل الخصم.', license: 'CC-BY-4.0', source: 'OpenStax', source_uri: 'https://huggingface.co/datasets/MBZUAI/Bactrian-X' },
    { id: 'd5', prompt: 'اذكر القانون الأول للديناميكا الحرارية.', response: 'الطاقة محفوظة ΔU = Q - W.', license: 'CC-BY-SA-4.0', source: 'Physics Open', source_uri: 'https://huggingface.co/datasets/facebook/flores' },
    // Bare Apache-2.0 without source_uri or manifest -> MUST be rejected!
    { id: 'd6', prompt: 'سؤال بترخيص غير متحقق المصدر', response: 'يجب رفضه.', license: 'Apache-2.0', source: 'Random Blog' },
  ];
  const runSeedA = cleanAndSplitDataset(dsSamples, [], { seed: 42, trainRatio: 0.5, valRatio: 0.25 });
  const runSeedB = cleanAndSplitDataset(dsSamples, [], { seed: 42, trainRatio: 0.5, valRatio: 0.25 });
  const emptyRes = cleanAndSplitDataset([dsSamples[0]], [], { seed: 42 });

  const d1Split = runSeedA.splits.train.some((x) => x.id === 'd1')
    ? 'train'
    : runSeedA.splits.val.some((x) => x.id === 'd1')
    ? 'val'
    : 'test';
  const d2Split = runSeedA.splits.train.some((x) => x.id === 'd2')
    ? 'train'
    : runSeedA.splits.val.some((x) => x.id === 'd2')
    ? 'val'
    : 'test';

  const datasetPass =
    runSeedA.stats.rejected_unlicensed_or_missing_source === 1 &&
    d1Split === d2Split &&
    runSeedA.stats.cross_split_leakage_count === 0 &&
    runSeedA.stats.splits_valid === true &&
    runSeedA.stats.zero_leakage_verified === true &&
    JSON.stringify(runSeedA.splits) === JSON.stringify(runSeedB.splits) &&
    emptyRes.stats.splits_valid === false &&
    emptyRes.stats.zero_leakage_verified === false;

  results.push({
    id: 'V2-DATASET-PROVENANCE-ZERO-LEAKAGE-05',
    name: 'Dataset Provenance Rejection, Auto-Clustered Paraphrases, Seeded Splits & Empty Split Rejection',
    status: datasetPass ? 'PASS' : 'FAIL',
    passed: datasetPass,
    details: {
      rejected_unverified_bare_apache: runSeedA.stats.rejected_unlicensed_or_missing_source,
      paraphrases_kept_same_split: `${d1Split} === ${d2Split}`,
      cross_split_leakage_count: runSeedA.stats.cross_split_leakage_count,
      empty_split_rejected: emptyRes.stats.splits_valid === false,
      reproducible_seed_match: JSON.stringify(runSeedA.splits) === JSON.stringify(runSeedB.splits),
    },
  });

  // 6. Dialogue & Memory Integration: Darija non-correction, Quality Gate rejects empty, Memory unverified + conflicts
  const brain = new AlhelbaweyPolymathBrain({ rootDir });
  const sid = `v2-int-${Date.now()}`;
  const t1 = await brain.processQuery({
    query: 'عايز أعمل review لـ commercial lease contract في مصر عشان فيه penalty clause غريبة',
    sessionId: sid,
    useLiveEngine: false,
  });
  const t2 = await brain.processQuery({
    query: 'واش كاين شي clause de résiliation في الدارجة ديال المغرب ولا خاصها القانون؟',
    sessionId: sid,
    useLiveEngine: false,
  });
  const emptyQc = brain.naturalDialogue.runQualityControl({
    draft: '   ',
    preparedTurn: { listening_mode: false, context_snapshot: { resolved_slots: {} } },
  });
  const memTurn = await brain.processQuery({
    query: 'تذكر أن رقم الملف التجريبي هو 774',
    sessionId: sid,
    useLiveEngine: false,
  });
  const conflictRes = brain.memory.upsert({
    key: 'حالة العقد',
    value: 'ساري',
    origin: 'user_dialogue',
  });
  const conflictRes2 = brain.memory.upsert({
    key: 'حالة العقد',
    value: 'منتهي',
    origin: 'user_dialogue',
  });

  const dialogueMemoryPass =
    t1.layers.natural_dialogue_engine.context_snapshot.resolved_slots.jurisdiction === 'Egypt' &&
    t2.layers.natural_dialogue_engine.intent !== 'correction' &&
    t2.layers.natural_dialogue_engine.context_snapshot.resolved_slots.jurisdiction === 'Egypt' &&
    emptyQc.passed === false &&
    emptyQc.issues.includes('EMPTY_OR_TRIVIAL_REPLY_REJECTED') &&
    memTurn.layers.long_term_memory.write_event?.record?.verified === false &&
    memTurn.layers.long_term_memory.write_event?.record?.verification_status === 'USER_ASSERTED_UNVERIFIED' &&
    conflictRes.action === 'inserted' &&
    conflictRes2.action === 'updated_with_conflict_audit' &&
    Boolean(conflictRes2.conflict);

  results.push({
    id: 'V2-DIALOGUE-MEMORY-QC-06',
    name: 'Darija Question Not Misclassified as Correction, Empty QC Rejection & Unverified User Memory + Conflicts',
    status: dialogueMemoryPass ? 'PASS' : 'FAIL',
    passed: dialogueMemoryPass,
    details: {
      darija_intent: t2.layers.natural_dialogue_engine.intent,
      jurisdiction_preserved: t2.layers.natural_dialogue_engine.context_snapshot.resolved_slots.jurisdiction,
      empty_qc_passed: emptyQc.passed,
      user_memory_verified_flag: memTurn.layers.long_term_memory.write_event?.record?.verified,
      conflict_detected: Boolean(conflictRes2.conflict),
    },
  });

  // 7. Weights Verifier Negative Tests & Preservation of Qwen3-1.7B + Recoverable Snapshot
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

    const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'MODEL_MANIFEST.json'), 'utf8'));
    const baseline = manifest.models.find((m) => m.id === 'qwen3-1.7b-baseline');
    const snapshotExists = fs.existsSync(path.join(rootDir, '.rollback_snapshot/brain/index.mjs'));

    weightChecks = {
      dummy_rejected: rDummy.ok === false && rDummy.status === 'REJECTED_PLACEHOLDER_OR_TRUNCATED',
      bad_magic_rejected: rMagic.ok === false && rMagic.status === 'REJECTED_INVALID_MAGIC',
      zero_tensor_rejected: rZero.ok === false && rZero.status === 'REJECTED_ZERO_TENSORS',
      sha_mismatch_rejected: rHash.ok === false && rHash.status === 'REJECTED_SHA256_MISMATCH',
      qwen3_17b_protected: baseline?.protected_do_not_delete === true,
      rollback_snapshot_preserved: snapshotExists,
    };
    weightPass = Object.values(weightChecks).every(Boolean);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  results.push({
    id: 'V2-WEIGHTS-AND-PRESERVATION-07',
    name: '4-Stage GGUF Negative Rejections, Qwen3-1.7B Protection & Rollback Snapshot Preservation',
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
