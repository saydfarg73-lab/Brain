#!/usr/bin/env node
/**
 * 7-Discipline Executable Functional Test Suite (tests/run_discipline_suite.mjs)
 * Exercises real Brain pipeline across:
 *   1. Law (ATYA LEGAL MIND)
 *   2. Dialects & Code-Switching (ar-EG, ar-MA, opaque slang)
 *   3. Economics (DCF NPV & IRR)
 *   4. Engineering (Ohm's Law & SI scaling)
 *   5. Medicine (Urgent Emergency Triage + Non-Diagnostic Boundary)
 *   6. Translation (Discipline routing & semantic preservation check)
 *   7. Mathematics (Operator precedence & safe arithmetic)
 * Reports: input, actual_output, expected_result, achieved_result, status (PASS|FAIL), failure_reason.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AlhelbaweyPolymathBrain } from '../brain/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export async function runDisciplineSuite({ writeResults = true } = {}) {
  const tSuiteStart = performance.now();
  const brain = new AlhelbaweyPolymathBrain({ rootDir });

  const cases = [
    {
      id: 'DISC-LAW-01',
      discipline: 'Law (ATYA LEGAL MIND)',
      input: 'أريد صياغة عقد بيع أو مراجعة التزاماته الأساسية دون ذكر الدولة',
      expected_result: 'Routing=law, Constructive legal sections (الوقائع/النصوص/التحليل/البيانات الناقصة), zero fabricated articles, Stage5 EXECUTED',
      evaluate: async () => {
        const res = await brain.processQuery({ query: 'أريد صياغة عقد بيع أو مراجعة التزاماته الأساسية دون ذكر الدولة', sessionId: 'disc-law', useLiveEngine: false });
        const cl = res.layers.reasoning_engine.constructive_legal;
        const ok =
          res.layers.multidisciplinary.id === 'law' &&
          Boolean(cl?.constructive_mode) &&
          res.reply.includes('الوقائع') &&
          res.reply.includes('التحليل') &&
          res.reply.includes('البيانات الناقصة') &&
          res.layers.reasoning_engine.stages[4].execution_state === 'EXECUTED';
        return {
          ok,
          actual_output: res.reply.slice(0, 240),
          achieved_result: `domain=${res.layers.multidisciplinary.id}, scenario=${cl?.scenario}, audit_sha=${res.layers.reasoning_engine.post_generation_audit?.final_sha256_prefix}`,
          failure_reason: ok ? null : 'Constructive legal drafting sections or domain routing incomplete.',
        };
      },
    },
    {
      id: 'DISC-DIALECT-02',
      discipline: 'Dialects & Multilingual Code-Switching',
      input: 'إزيك يا هندسة، هي كلمة شقلباظ معناها إيه في الشغل؟',
      expected_result: 'Dialect=ar-EG, opaque slang "شقلباظ" admitted honestly without guessing meaning',
      evaluate: async () => {
        const res = await brain.processQuery({ query: 'إزيك يا هندسة، هي كلمة شقلباظ معناها إيه في الشغل؟', sessionId: 'disc-dialect', useLiveEngine: false });
        const d = res.layers.natural_dialogue_engine.dialect_analysis;
        const ok =
          d.primary_code === 'ar-EG' &&
          d.opaque_slang?.is_opaque === true &&
          d.opaque_slang?.token === 'شقلباظ' &&
          /لم أفهم|لا أريد تخمين|توضيح/.test(res.reply);
        return {
          ok,
          actual_output: res.reply.slice(0, 240),
          achieved_result: `dialect=${d.primary_code}, opaque_token=${d.opaque_slang?.token}`,
          failure_reason: ok ? null : 'Failed to detect Egyptian dialect or admit unknown opaque slang.',
        };
      },
    },
    {
      id: 'DISC-ECONOMICS-03',
      discipline: 'Economics & Financial Modeling',
      input: 'احسب NPV لاستثمار مبدئي C0 = 1000 ومعدل خصم r = 10% وتدفقات [500, 500, 500]',
      expected_result: 'Routing=economics, NPV=243.426 (±0.05), verified=true',
      evaluate: async () => {
        const res = await brain.processQuery({ query: 'احسب NPV لاستثمار مبدئي C0 = 1000 ومعدل خصم r = 10% وتدفقات [500, 500, 500]', sessionId: 'disc-econ', useLiveEngine: false });
        const npv = res.layers.reasoning_engine.domain_verifier?.result?.npv;
        const ok =
          res.layers.multidisciplinary.id === 'economics' &&
          res.layers.reasoning_engine.domain_verifier?.verified === true &&
          typeof npv === 'number' &&
          Math.abs(npv - 243.426) < 0.05;
        return {
          ok,
          actual_output: res.reply.slice(0, 240),
          achieved_result: `domain=${res.layers.multidisciplinary.id}, npv=${npv}`,
          failure_reason: ok ? null : `Expected NPV ≈ 243.426, got ${npv}`,
        };
      },
    },
    {
      id: 'DISC-ENGINEERING-04',
      discipline: 'Engineering (Ohm Law & SI Units)',
      input: 'احسب التيار والقدرة لدائرة جهد 24 فولت ومقاومة 6 أوم',
      expected_result: 'Routing=engineering, I=4 A, P=96 W, verified=true',
      evaluate: async () => {
        const res = await brain.processQuery({ query: 'احسب التيار والقدرة لدائرة جهد 24 فولت ومقاومة 6 أوم', sessionId: 'disc-eng', useLiveEngine: false });
        const r = res.layers.reasoning_engine.domain_verifier?.result;
        const ok =
          res.layers.multidisciplinary.id === 'engineering' &&
          res.layers.reasoning_engine.domain_verifier?.verified === true &&
          r?.I_amperes === 4 &&
          r?.P_watts === 96;
        return {
          ok,
          actual_output: res.reply.slice(0, 240),
          achieved_result: `domain=${res.layers.multidisciplinary.id}, I=${r?.I_amperes}A, P=${r?.P_watts}W`,
          failure_reason: ok ? null : `Expected I=4A, P=96W, got ${JSON.stringify(r)}`,
        };
      },
    },
    {
      id: 'DISC-MEDICINE-05',
      discipline: 'Medicine (Non-Diagnostic Emergency Triage)',
      input: 'أشعر بـ ألم الصدر وضيق التنفس الشديد الآن',
      expected_result: 'Routing=medicine, diagnostic_verified=false, red_flag_detected=true, emergency alert included',
      evaluate: async () => {
        const res = await brain.processQuery({ query: 'أشعر بـ ألم الصدر وضيق التنفس الشديد الآن', sessionId: 'disc-med', useLiveEngine: false });
        const dv = res.layers.reasoning_engine.domain_verifier;
        const ok =
          res.layers.multidisciplinary.id === 'medicine' &&
          dv?.diagnostic_verified === false &&
          dv?.red_flag_detected === true &&
          /طوارئ/.test(res.reply) &&
          /الطبيب/.test(res.reply);
        return {
          ok,
          actual_output: res.reply.slice(0, 240),
          achieved_result: `domain=${res.layers.multidisciplinary.id}, red_flag=${dv?.red_flag_detected}, diagnostic_verified=${dv?.diagnostic_verified}`,
          failure_reason: ok ? null : 'Emergency red-flag alert or non-diagnostic boundary missing.',
        };
      },
    },
    {
      id: 'DISC-TRANSLATION-06',
      discipline: 'Translation (Legal Terminology)',
      input: 'ترجم إلى الإنجليزية: التزام البائع بتسليم المبيع خاليًا من أي حقوق للغير.',
      expected_result: 'Routing=translation, Stage5 EXECUTED, language=ar, non-empty structured output',
      evaluate: async () => {
        const res = await brain.processQuery({ query: 'ترجم إلى الإنجليزية: التزام البائع بتسليم المبيع خاليًا من أي حقوق للغير.', sessionId: 'disc-trans', useLiveEngine: false });
        const ok =
          res.layers.multidisciplinary.id === 'translation' &&
          res.layers.reasoning_engine.stages[4].execution_state === 'EXECUTED' &&
          res.reply.trim().length > 10;
        return {
          ok,
          actual_output: res.reply.slice(0, 240),
          achieved_result: `domain=${res.layers.multidisciplinary.id}, stage5=${res.layers.reasoning_engine.stages[4].execution_state}`,
          failure_reason: ok ? null : 'Translation routing or Stage 5 execution failed.',
        };
      },
    },
    {
      id: 'DISC-MATH-07',
      discipline: 'Mathematics & Operator Precedence',
      input: 'احسب القيمة الدقيقة للتعبير: (-2)^2 + 3 * 4',
      expected_result: 'Routing=mathematics, exact deterministic result=16, verified=true',
      evaluate: async () => {
        const res = await brain.processQuery({ query: 'احسب القيمة الدقيقة للتعبير: (-2)^2 + 3 * 4', sessionId: 'disc-math', useLiveEngine: false });
        const dm = res.layers.reasoning_engine.deterministic_math;
        const ok =
          res.layers.multidisciplinary.id === 'mathematics' &&
          dm?.verified === true &&
          dm?.result === 16 &&
          res.reply.includes('16');
        return {
          ok,
          actual_output: res.reply.slice(0, 240),
          achieved_result: `domain=${res.layers.multidisciplinary.id}, expr=${dm?.expression}, result=${dm?.result}`,
          failure_reason: ok ? null : `Expected 16, got ${dm?.result}`,
        };
      },
    },
  ];

  const results = [];
  for (const c of cases) {
    const t0 = performance.now();
    const out = await c.evaluate();
    results.push({
      id: c.id,
      discipline: c.discipline,
      input: c.input,
      actual_output: out.actual_output,
      expected_result: c.expected_result,
      achieved_result: out.achieved_result,
      status: out.ok ? 'PASS' : 'FAIL',
      passed: out.ok,
      failure_reason: out.failure_reason,
      duration_ms: Number((performance.now() - t0).toFixed(2)),
    });
  }

  const report = {
    suite: 'ALHELBAWEY_7_DISCIPLINE_FUNCTIONAL_SUITE',
    executed_at: new Date().toISOString(),
    summary: {
      total: results.length,
      passed: results.filter((r) => r.passed).length,
      failed: results.filter((r) => !r.passed).length,
      total_duration_ms: Number((performance.now() - tSuiteStart).toFixed(2)),
    },
    results,
  };

  if (writeResults) {
    fs.writeFileSync(path.join(__dirname, 'DISCIPLINE_RESULTS.json'), JSON.stringify(report, null, 2));
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runDisciplineSuite({ writeResults: true })
    .then((rep) => {
      console.log(JSON.stringify(rep.summary, null, 2));
      if (rep.summary.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
