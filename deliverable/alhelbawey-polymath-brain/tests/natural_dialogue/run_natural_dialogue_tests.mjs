#!/usr/bin/env node
/**
 * Executable Natural Dialogue Test Runner (tests/natural_dialogue/run_natural_dialogue_tests.mjs — v2.1)
 * Verifies:
 *   - Multi-turn 10-turn flow + slot correction + listening mode + topic switch & return + memory recall
 *   - Moroccan Darija code-switching question NEVER misclassified as correction and NEVER overwrites Egypt jurisdiction
 *   - Quality gate strictly enforces non-empty replies across EVERY turn
 *   - No over-retrieval of Art. 163 when Art. 147 is requested
 *   - Stage 5 Post-Generation Audit executes on every turn
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AlhelbaweyPolymathBrain } from '../../brain/index.mjs';
import { LlamaCppAdapter } from '../../inference/llama_cpp_adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

export async function runNaturalDialogueTests({ writeResults = true, useLiveEngine = false } = {}) {
  const scenariosData = JSON.parse(fs.readFileSync(path.join(__dirname, 'scenarios.json'), 'utf8'));
  const brain = new AlhelbaweyPolymathBrain({ rootDir });
  const llama = new LlamaCppAdapter();
  const health = await llama.healthCheck();

  const transcripts = [];
  const evaluations = [];

  for (const sc of scenariosData.scenarios) {
    const sid = `nd-${sc.id}-${Date.now()}`;
    const turnLogs = [];
    const t0 = performance.now();

    for (let i = 0; i < sc.turns.length; i++) {
      const userMsg = sc.turns[i];
      const res = await brain.processQuery({
        query: userMsg,
        sessionId: sid,
        useLiveEngine: Boolean(useLiveEngine && health.reachable),
        maxTokens: 120,
      });

      turnLogs.push({
        turn: i + 1,
        user: userMsg,
        assistant: res.reply,
        used_live_llm: res.layers.inference_engine.used_live_llm,
        intent: res.layers.natural_dialogue_engine.intent,
        dialect: res.layers.natural_dialogue_engine.dialect_analysis.primary_code,
        secondary_languages: res.layers.natural_dialogue_engine.dialect_analysis.secondary_languages,
        active_topic: res.layers.natural_dialogue_engine.context_snapshot.active_topic,
        topic_transition: res.layers.natural_dialogue_engine.context_snapshot.topic_transition,
        resolved_slots: res.layers.natural_dialogue_engine.context_snapshot.resolved_slots,
        correction_info: res.layers.natural_dialogue_engine.context_snapshot.correction_info,
        listening_mode: res.layers.natural_dialogue_engine.listening_mode,
        quality_control: res.layers.natural_dialogue_engine.quality_control,
        citations: res.epistemic_summary.citations.map((c) => c.id),
        stage5_status: res.layers.reasoning_engine.stages?.[4]?.status,
        stage5_execution_state: res.layers.reasoning_engine.stages?.[4]?.execution_state,
      });
    }

    let passed = true;
    const checks = {
      all_turns_qc_passed_non_empty: turnLogs.every(
        (t) => t.quality_control?.passed === true && (t.quality_control?.checked_reply || '').trim().length >= 2
      ),
      all_turns_stage5_executed: turnLogs.every(
        (t) =>
          t.stage5_execution_state === 'EXECUTED' &&
          ['PASS', 'PARTIAL', 'FAIL', 'BLOCKED'].includes(t.stage5_status)
      ),
    };

    if (sc.id === 'ND-LONG-10TURNS') {
      const t3 = turnLogs[2];
      const t6 = turnLogs[5];
      const t7 = turnLogs[6];
      const t8 = turnLogs[7];
      const t9 = turnLogs[8];
      const t10 = turnLogs[9];
      checks.turns_count_ge_10 = turnLogs.length >= 10;
      checks.amount_corrected_to_8500 = t3.resolved_slots.amount === '8500 جنيه';
      checks.listening_mode_no_solutions =
        t6.listening_mode === true && !/أنصحك|الحل هو|يجب عليك/i.test(t6.assistant);
      checks.returned_to_lease_topic = t7.topic_transition.returned_to_prior === true && t7.active_topic === 'lease_contract';
      checks.art147_without_art163_overretrieval = t8.citations.includes('egy-civil-147') && !t8.citations.includes('egy-civil-163');
      checks.single_question_honored = t9.intent === 'single_question_request' && t9.assistant.split('؟').length <= 2;
      checks.recalled_name_and_revised_amount =
        t10.resolved_slots.user_name === 'طارق' && t10.resolved_slots.amount === '8500 جنيه';
      passed = Object.values(checks).every(Boolean);
    } else if (sc.id === 'ND-TOPIC-SWITCH-02') {
      checks.switched_to_finance = turnLogs[1].active_topic === 'finance_economics';
      checks.returned_to_labor = turnLogs[2].topic_transition.returned_to_prior === true && turnLogs[2].active_topic === 'labor_law';
      checks.jurisdiction_retained = turnLogs[2].resolved_slots.jurisdiction === 'Saudi Arabia';
      passed = Object.values(checks).every(Boolean);
    } else if (sc.id === 'ND-CODESWITCH-03') {
      checks.eg_en_codeswitch = turnLogs[0].dialect === 'ar-EG';
      checks.ma_fr_codeswitch = turnLogs[1].dialect === 'ar-MA' && turnLogs[1].secondary_languages.includes('fr');
      checks.darija_question_not_misclassified_as_correction =
        turnLogs[1].intent !== 'correction' && turnLogs[1].correction_info?.is_correction === false;
      checks.egypt_jurisdiction_not_overwritten_by_darija_mention =
        turnLogs[1].resolved_slots.jurisdiction === 'Egypt';
      passed = Object.values(checks).every(Boolean);
    } else if (sc.id === 'ND-LISTENING-04') {
      checks.listening_active = turnLogs[0].listening_mode === true;
      checks.no_unsolicited_advice = !/أنصحك|يجب عليك|الحل هو/i.test(turnLogs[0].assistant);
      passed = Object.values(checks).every(Boolean);
    } else if (sc.id === 'ND-IDIOM-05') {
      checks.idiom_1_understood = /إمكاناتك|حدود/.test(turnLogs[0].assistant);
      checks.idiom_2_understood = /الخلافات|صفحة جديدة/.test(turnLogs[1].assistant);
      passed = Object.values(checks).every(Boolean);
    } else if (sc.id === 'ND-TYPOS-06') {
      checks.understood_typo_retrieved_163 = /163|المسؤولية التقصيرية|يلزم من ارتكبه بالتعويض/.test(turnLogs[0].assistant);
      passed = Object.values(checks).every(Boolean);
    } else if (sc.id === 'ND-UNKNOWN-SLANG-07') {
      checks.admitted_unknown = /لم أفهم|لا أريد تخمين|توضيحه/.test(turnLogs[0].assistant);
      passed = Object.values(checks).every(Boolean);
    }

    evaluations.push({
      id: sc.id,
      type: sc.type,
      turns_count: turnLogs.length,
      passed,
      checks,
      duration_ms: Number((performance.now() - t0).toFixed(2)),
    });

    transcripts.push({
      id: sc.id,
      description: sc.description,
      live_llm_used: health.reachable,
      turns: turnLogs,
    });
  }

  const report = {
    executed_at: new Date().toISOString(),
    llama_server_reachable: health.reachable,
    summary: {
      total_scenarios: evaluations.length,
      passed: evaluations.filter((e) => e.passed).length,
      failed: evaluations.filter((e) => !e.passed).length,
      note: health.reachable
        ? 'Evaluated with live llama.cpp server.'
        : 'Dialogue engine, context manager, memory, and safety verified live; free-form GGUF generation awaits local llama-server.',
    },
    evaluations,
    transcripts,
  };

  if (writeResults) {
    fs.writeFileSync(path.join(__dirname, 'RESULTS.json'), JSON.stringify(report, null, 2));
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runNaturalDialogueTests({ writeResults: true })
    .then((rep) => {
      console.log(JSON.stringify(rep.summary, null, 2));
      if (rep.summary.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
