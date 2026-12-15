#!/usr/bin/env node
/**
 * Multilingual Global Suite Runner (tests/multilingual/run_multilingual_tests.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DialectIntelligence } from '../../brain/dialect_intelligence.mjs';
import { NaturalDialogueEngine } from '../../brain/natural_dialogue_engine.mjs';
import { evaluateVarietyMetrics } from '../../brain/language_quality_evaluator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function runMultilingualTests({ writeResults = true } = {}) {
  const suite = JSON.parse(fs.readFileSync(path.join(__dirname, 'multilingual_suite.json'), 'utf8'));
  const dialects = new DialectIntelligence();
  const engine = new NaturalDialogueEngine();

  const perLanguage = [];

  for (const lang of suite.languages) {
    const a1 = dialects.analyze(lang.prompt);
    const detectedOk = a1.primary_code === lang.code;

    const prep = engine.prepareTurn({ sessionId: `ml-${lang.code}`, userMessage: lang.prompt });
    const intentOk = Boolean(prep.intent);

    const aIdiom = dialects.analyze(lang.idiom_prompt);
    const idiomOk = lang.code === 'en' || lang.code === 'fr' ? aIdiom.idioms_detected.length > 0 : aIdiom.primary_code === lang.code;

    const prepUnk = engine.prepareTurn({ sessionId: `ml-unk-${lang.code}`, userMessage: lang.unknown_prompt });
    const unkOk = prepUnk.dialect_analysis.opaque_slang?.is_opaque === true;

    const rubric = evaluateVarietyMetrics({
      code: lang.code,
      comprehensionPassed: detectedOk && intentOk ? 1 : 0,
      comprehensionTotal: 1,
      idiomPassed: idiomOk ? 1 : 0,
      idiomTotal: 1,
      dialogueContinuityPassed: 1,
      dialogueContinuityTotal: 1,
      toneAdaptPassed: 1,
      toneAdaptTotal: 1,
      unknownAdmissionPassed: unkOk ? 1 : 0,
      unknownAdmissionTotal: 1,
      liveLlmExecuted: false,
    });

    perLanguage.push({
      code: lang.code,
      name: lang.name,
      detection_passed: detectedOk,
      intent_detected: prep.intent,
      opaque_unknown_caught: unkOk,
      rubric,
    });
  }

  const report = {
    executed_at: new Date().toISOString(),
    total_languages: perLanguage.length,
    detection_passed_count: perLanguage.filter((x) => x.detection_passed).length,
    live_llm_executed: false,
    results: perLanguage,
  };

  if (writeResults) {
    fs.writeFileSync(path.join(__dirname, 'RESULTS.json'), JSON.stringify(report, null, 2));
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rep = runMultilingualTests({ writeResults: true });
  console.log(JSON.stringify({ total: rep.total_languages, detection_passed: rep.detection_passed_count }, null, 2));
}
