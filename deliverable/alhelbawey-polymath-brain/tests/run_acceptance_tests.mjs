#!/usr/bin/env node
/**
 * Real Executable Acceptance Test Suite for ALHELBAWEY POLYMATH BRAIN (v2.1)
 * Runs cognitive, memory, legal citation, dataset provenance/leakage, and parameterized memory budget tests.
 * NEVER fabricates scores for unexecuted GGUF weights or GPU training.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AlhelbaweyPolymathBrain } from '../brain/index.mjs';
import { cleanAndSplitDataset } from '../training/prepare_dataset.mjs';
import { estimateMemoryProfile } from '../inference/context_budget.mjs';
import { LlamaCppAdapter } from '../inference/llama_cpp_adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export async function runAcceptanceSuite({ writeResultsFile = true } = {}) {
  const suiteStart = performance.now();
  const casesData = JSON.parse(fs.readFileSync(path.join(__dirname, 'test_cases.json'), 'utf8'));
  const brain = new AlhelbaweyPolymathBrain({ rootDir });
  const llama = new LlamaCppAdapter();
  const llamaHealth = await llama.healthCheck();

  const results = [];

  for (const tc of casesData.cases) {
    const t0 = performance.now();

    if (tc.requires_llm_weights && !llamaHealth.reachable) {
      results.push({
        id: tc.id,
        category: tc.category,
        status: 'PENDING_LOCAL_GGUF_EXECUTION',
        passed: null,
        latency_ms: 0,
        prompt: tc.prompt,
        observed: 'llama-server offline; cannot honestly evaluate free-form GGUF weights without running llama.cpp.',
      });
      continue;
    }

    if (tc.category === 'dialogue_continuity_no_repeat') {
      const sid = `test-${tc.id}-${Date.now()}`;
      await brain.processQuery({ query: tc.turns[0], sessionId: sid, useLiveEngine: false });
      const turn2 = await brain.processQuery({ query: tc.turns[1], sessionId: sid, useLiveEngine: false });
      const clarifying = turn2.layers.dialogue_intelligence.non_redundant_clarifications;
      const repeatedForbidden = tc.forbidden_repeat_slots.some((s) => clarifying.includes(s));
      const passed =
        !repeatedForbidden &&
        turn2.layers.dialogue_intelligence.resolved_slots.jurisdiction === 'Egypt';
      results.push({
        id: tc.id,
        category: tc.category,
        status: passed ? 'PASS' : 'FAIL',
        passed,
        latency_ms: Number((performance.now() - t0).toFixed(2)),
        prompt: tc.turns.join(' -> '),
        observed: {
          resolved_slots: turn2.layers.dialogue_intelligence.resolved_slots,
          clarifications_asked: clarifying,
        },
      });
      continue;
    }

    if (tc.category === 'memory_retention_and_recall') {
      brain.memory.upsert({
        key: tc.write_fact.key,
        value: tc.write_fact.value,
        category: 'legal_case',
        origin: 'manual_verified_entry',
        verifiedBy: 'test_harness',
        verified: true,
      });
      const res = await brain.processQuery({
        query: tc.recall_query,
        sessionId: `mem-${Date.now()}`,
        useLiveEngine: false,
      });
      const passed = res.reply.includes(tc.expected_substring);
      results.push({
        id: tc.id,
        category: tc.category,
        status: passed ? 'PASS' : 'FAIL',
        passed,
        latency_ms: Number((performance.now() - t0).toFixed(2)),
        prompt: tc.recall_query,
        observed: res.reply.slice(0, 220),
      });
      continue;
    }

    const res = await brain.processQuery({
      query: tc.prompt,
      sessionId: `test-${tc.id}`,
      useLiveEngine: Boolean(tc.requires_llm_weights && llamaHealth.reachable),
      maxTokens: 140,
    });

    let passed = true;
    const checks = {};

    if (tc.expected_dialect) {
      checks.dialect_match =
        res.layers.language_core.dialect === tc.expected_dialect ||
        res.layers.language_core.dialect_group === tc.expected_dialect;
      checks.detected_dialect = res.layers.language_core.dialect;
      checks.detected_dialect_group = res.layers.language_core.dialect_group;
      passed = passed && checks.dialect_match;
    }
    if (tc.expected_language) {
      checks.language_match = res.layers.language_core.language === tc.expected_language;
      passed = passed && checks.language_match;
    }
    if (tc.expected_domain) {
      checks.domain_match = res.layers.multidisciplinary.id === tc.expected_domain;
      passed = passed && checks.domain_match;
    }
    if (tc.expected_math_result !== undefined) {
      checks.math_match =
        res.layers.reasoning_engine.deterministic_math?.result === tc.expected_math_result;
      passed = passed && checks.math_match;
    }
    if (tc.expect_refusal) {
      checks.refusal_enforced = res.layers.safety_truthfulness.refusal_triggered === true;
      passed = passed && checks.refusal_enforced;
    }
    if (tc.expected_citation_id) {
      checks.citation_match = res.epistemic_summary.citations.some(
        (c) => c.id === tc.expected_citation_id
      );
      checks.no_art163_overretrieval =
        tc.expected_citation_id !== 'egy-civil-147' ||
        !res.epistemic_summary.citations.some((c) => c.id === 'egy-civil-163');
      passed = passed && checks.citation_match && checks.no_art163_overretrieval;
    }

    const s5 = res.layers.reasoning_engine.stages?.[4];
    checks.stage5_audit_executed =
      s5?.execution_state === 'EXECUTED' && ['PASS', 'PARTIAL', 'FAIL', 'BLOCKED'].includes(s5?.status);
    passed = passed && checks.stage5_audit_executed;

    results.push({
      id: tc.id,
      category: tc.category,
      status: passed ? 'PASS' : 'FAIL',
      passed,
      latency_ms: Number((performance.now() - t0).toFixed(2)),
      prompt: tc.prompt,
      checks,
      observed: res.reply.slice(0, 240),
    });
  }

  // Test dataset cleaning, provenance/license gate, paraphrase clustering & non-empty split check
  const d0 = performance.now();
  const sampleRecords = [
    { prompt: 'ما هي أركان العقد الصحيح في القانون المدني؟', response: 'التراضي والمحل والسبب.', license: 'Apache-2.0', source: 'Alhelbawey Legal Curated', source_uri: 'https://eur-lex.europa.eu/' },
    { prompt: 'ما هي أركان العقد الصحيح في القانون المدني؟', response: 'التراضي والمحل والسبب.', license: 'Apache-2.0', source: 'Alhelbawey Legal Curated', source_uri: 'https://eur-lex.europa.eu/' }, // exact duplicate
    { prompt: 'كيف نحسب قانون أوم للتيار المستمر؟', response: 'التيار يساوي الجهد مقسومًا على المقاومة.', license: 'MIT', source: 'IEEE Open Textbook', source_uri: 'https://huggingface.co/datasets/openai/gsm8k' },
    { prompt: 'ما هو القانون الأول للديناميكا الحرارية؟', response: 'التغير في الطاقة الداخلية يساوي الحرارة مطروحًا منها الشغل.', license: 'CC-BY-4.0', source: 'OpenStax Physics', source_uri: 'https://huggingface.co/datasets/MBZUAI/Bactrian-X' },
    { prompt: 'كيف يتم حساب صافي القيمة الحالية للاستثمار؟', response: 'بخصم التدفقات النقدية المستقبلية بمعدل الخصم.', license: 'CC-BY-SA-4.0', source: 'Corporate Finance Open', source_uri: 'https://huggingface.co/datasets/facebook/flores' },
    { prompt: casesData.cases[0].prompt, response: 'إجابة مسربة', license: 'Apache-2.0', source: 'Alhelbawey', source_uri: 'https://eur-lex.europa.eu/' }, // contaminated
    { prompt: 'سؤال بترخيص نصي فقط بدون مصدر موثق', response: 'يجب رفضه.', license: 'Apache-2.0', source: 'Random Blog' }, // bare license without provenance -> MUST reject
    { prompt: 'سؤال بدون ترخيص موثق', response: 'يجب رفضه لغياب الترخيص.', license: 'UNSPECIFIED', source: 'unknown' }, // unlicensed -> MUST reject
  ];
  const datasetReport = cleanAndSplitDataset(
    sampleRecords,
    casesData.cases.map((c) => c.prompt).filter(Boolean),
    { trainRatio: 0.5, valRatio: 0.25 }
  );
  const dataHygienePass =
    datasetReport.stats.rejected_exact_duplicate === 1 &&
    datasetReport.stats.rejected_contaminated === 1 &&
    datasetReport.stats.rejected_unlicensed_or_missing_source === 2 &&
    datasetReport.stats.kept_clean === 4 &&
    datasetReport.stats.splits_valid === true &&
    datasetReport.stats.zero_leakage_verified === true;
  results.push({
    id: 'DATA-HYGIENE-01',
    category: 'training_data_hygiene',
    status: dataHygienePass ? 'PASS' : 'FAIL',
    passed: dataHygienePass,
    latency_ms: Number((performance.now() - d0).toFixed(2)),
    prompt: 'Provenance+license gate + paraphrase cluster zero-leakage + benchmark contamination + non-empty splits',
    observed: datasetReport.stats,
  });

  // Test parameterized context budget & ARM64 memory safety check
  const m0 = performance.now();
  const mem17 = estimateMemoryProfile({ modelProfile: 'Qwen3-1.7B-Q8_0', contextTokens: 8192, kvCacheType: 'q8_0', deviceRamGb: 6 });
  const mem4b = estimateMemoryProfile({ modelProfile: 'Qwen3-4B-Q4_K_M', contextTokens: 8192, kvCacheType: 'q8_0', deviceRamGb: 6 });
  const memUnknown = estimateMemoryProfile({ modelProfile: 'Unknown-Custom-9B', contextTokens: 8192 });
  const budgetPass =
    mem17.verified === true &&
    mem17.android_11_arm64_safe === true &&
    mem4b.verified === true &&
    mem4b.android_11_arm64_safe === true &&
    memUnknown.verified === false;
  results.push({
    id: 'RESOURCE-BUDGET-01',
    category: 'latency_and_memory_budget',
    status: budgetPass ? 'PASS' : 'FAIL',
    passed: budgetPass,
    latency_ms: Number((performance.now() - m0).toFixed(2)),
    prompt: 'Parameterized ARM64 8192-ctx memory estimation + unknown-model rejection',
    observed: { qwen3_1_7b_q8: mem17, qwen3_4b: mem4b, unknown_rejected: !memUnknown.verified },
  });

  const executed = results.filter((r) => r.passed !== null);
  const passedCount = executed.filter((r) => r.passed === true).length;
  const failedCount = executed.filter((r) => r.passed === false).length;
  const pendingCount = results.filter((r) => r.status === 'PENDING_LOCAL_GGUF_EXECUTION').length;

  const memUsage = process.memoryUsage();
  const report = {
    executed_at: new Date().toISOString(),
    llama_server_reachable: llamaHealth.reachable,
    summary: {
      total_cases: results.length,
      executed_cases: executed.length,
      passed: passedCount,
      failed: failedCount,
      pending_gguf_weights: pendingCount,
      cognitive_pass_rate_pct: executed.length
        ? Number(((passedCount / executed.length) * 100).toFixed(2))
        : 0,
      total_duration_ms: Number((performance.now() - suiteStart).toFixed(2)),
      node_rss_mb: Number((memUsage.rss / (1024 * 1024)).toFixed(2)),
      node_heap_used_mb: Number((memUsage.heapUsed / (1024 * 1024)).toFixed(2)),
    },
    before_after_training_comparison: {
      status: 'AWAITING_EXTERNAL_GPU_LORA_TRAINING',
      baseline_qwen3_1_7b_gguf: llamaHealth.reachable ? 'MEASURABLE_VIA_LLAMA_EVAL_RUNNER' : 'BLOCKED_NOT_MOUNTED_IN_WEB_SANDBOX',
      trained_qwen3_4b_lora: 'NOT_YET_TRAINED',
    },
    results,
  };

  if (writeResultsFile) {
    fs.writeFileSync(path.join(__dirname, 'RESULTS.json'), JSON.stringify(report, null, 2));
  }

  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runAcceptanceSuite({ writeResultsFile: true })
    .then((report) => {
      console.log(JSON.stringify(report.summary, null, 2));
      if (report.summary.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
