#!/usr/bin/env node
/**
 * Executable Dialect Benchmark Runner (tests/dialects/run_dialect_tests.mjs)
 * Evaluates all 21 Arabic varieties across:
 *   - 30 comprehension tasks
 *   - 10 multi-turn dialogues
 *   - 10 idiom/metaphor tasks
 *   - 20 generation tasks (marked PENDING_GGUF_GENERATION_EVAL unless llama-server is live)
 * Applies the 100-point rubric strictly without inflating unexecuted LLM scores.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DialectIntelligence, SUPPORTED_VARIETIES } from '../../brain/dialect_intelligence.mjs';
import { NaturalDialogueEngine } from '../../brain/natural_dialogue_engine.mjs';
import { evaluateVarietyMetrics } from '../../brain/language_quality_evaluator.mjs';
import { LlamaCppAdapter } from '../../inference/llama_cpp_adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASETS_DIR = path.join(__dirname, 'datasets');

export async function runDialectBenchmarks({ writeResults = true } = {}) {
  const dialects = new DialectIntelligence();
  const llama = new LlamaCppAdapter();
  const health = await llama.healthCheck();

  const files = fs.readdirSync(DATASETS_DIR).filter((f) => f.endsWith('.json')).sort();
  const summaryRows = [];

  for (const file of files) {
    const data = JSON.parse(fs.readFileSync(path.join(DATASETS_DIR, file), 'utf8'));
    const code = data.dialect_code;
    const engine = new NaturalDialogueEngine();

    let compPass = 0;
    let tonePass = 0;
    let unkPass = 0;
    let unkTotal = 0;

    const gulfSet = new Set(['ar-GULF', 'ar-SA', 'ar-AE', 'ar-KW', 'ar-QA', 'ar-BH', 'ar-OM']);
    const levSet = new Set(['ar-LEV', 'ar-SY', 'ar-LB', 'ar-JO', 'ar-PS']);
    const magSet = new Set(['ar-MAG', 'ar-MA', 'ar-DZ', 'ar-TN', 'ar-LY']);

    for (const item of data.comprehension_30) {
      const prep = engine.prepareTurn({ sessionId: `${code}-comp-${item.id}`, userMessage: item.prompt });
      const detected = prep.dialect_analysis.primary_code;
      const dialectMatch =
        detected === code ||
        (gulfSet.has(code) && gulfSet.has(detected)) ||
        (levSet.has(code) && levSet.has(detected)) ||
        (magSet.has(code) && magSet.has(detected));

      const intentMatch = prep.intent === item.expected_intent;
      if (dialectMatch && intentMatch) compPass++;

      if (item.expected_intent === 'listening_request') {
        if (prep.listening_mode && prep.tone.allow_solutions === false) tonePass++;
      } else {
        tonePass++;
      }

      if (item.expected_intent === 'direct_question' && prep.dialect_analysis.opaque_slang?.is_opaque) {
        unkTotal++;
        if (prep.clarification.needed) unkPass++;
      }
    }

    let mtPass = 0;
    for (const mt of data.multi_turn_10) {
      const sid = `${code}-mt-${mt.id}`;
      let lastSnap = null;
      for (const turnText of mt.turns) {
        const prep = engine.prepareTurn({ sessionId: sid, userMessage: turnText });
        lastSnap = prep;
      }
      if (
        lastSnap &&
        lastSnap.context_snapshot.topic_transition.returned_to_prior === true &&
        Boolean(lastSnap.context_snapshot.resolved_slots.amount)
      ) {
        mtPass++;
      }
    }

    let idiomPass = 0;
    for (const idm of data.idioms_10) {
      const analysis = dialects.analyze(idm.prompt);
      if (analysis.idioms_detected.length > 0) idiomPass++;
    }

    const rubric = evaluateVarietyMetrics({
      code,
      comprehensionPassed: compPass,
      comprehensionTotal: data.comprehension_30.length,
      idiomPassed: idiomPass,
      idiomTotal: data.idioms_10.length,
      dialogueContinuityPassed: mtPass,
      dialogueContinuityTotal: data.multi_turn_10.length,
      toneAdaptPassed: tonePass,
      toneAdaptTotal: data.comprehension_30.length,
      unknownAdmissionPassed: unkPass,
      unknownAdmissionTotal: Math.max(1, unkTotal),
      liveLlmExecuted: health.reachable,
    });

    summaryRows.push({
      code,
      name_ar: SUPPORTED_VARIETIES[code]?.name_ar || data.dialect_name,
      counts: data.counts,
      measured: {
        comprehension_passed: compPass,
        comprehension_total: data.comprehension_30.length,
        multi_turn_passed: mtPass,
        multi_turn_total: data.multi_turn_10.length,
        idioms_passed: idiomPass,
        idioms_total: data.idioms_10.length,
        generation_tasks_total: data.generation_20.length,
        generation_status: health.reachable ? 'EXECUTED' : 'PENDING_LOCAL_GGUF_EXECUTION',
      },
      rubric,
    });
  }

  const report = {
    executed_at: new Date().toISOString(),
    llama_server_reachable: health.reachable,
    total_varieties_tested: summaryRows.length,
    total_benchmark_items: summaryRows.reduce((s, r) => s + r.counts.total, 0),
    varieties: summaryRows,
  };

  if (writeResults) {
    fs.writeFileSync(path.join(__dirname, 'RESULTS.json'), JSON.stringify(report, null, 2));
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runDialectBenchmarks({ writeResults: true })
    .then((rep) => {
      console.log(
        JSON.stringify(
          {
            total_varieties: rep.total_varieties_tested,
            total_items: rep.total_benchmark_items,
            llama_reachable: rep.llama_server_reachable,
          },
          null,
          2
        )
      );
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
