/**
 * Language & Dialect Quality Evaluator (brain/language_quality_evaluator.mjs)
 * Implements the mandatory 100-point rubric:
 *   - intent_and_meaning: 20  (Acceptance >= 90% => >= 18/20)
 *   - language_naturalness: 20
 *   - dialogue_continuity: 15
 *   - dialect_and_idioms: 15
 *   - answer_accuracy: 15
 *   - tone_adaptation: 10
 *   - unknown_admission: 5
 * Total: 100 | Certified Acceptance Gate: >= 85/100 AND intent >= 90% AND live LLM executed.
 *
 * Strictly NEVER assigns default scores or marks LLM-dependent criteria as passed without real llama.cpp execution.
 */

export const RUBRIC_WEIGHTS = {
  intent_and_meaning: 20,
  language_naturalness: 20,
  dialogue_continuity: 15,
  dialect_and_idioms: 15,
  answer_accuracy: 15,
  tone_adaptation: 10,
  unknown_admission: 5,
};

export function evaluateVarietyMetrics({
  code,
  comprehensionPassed,
  comprehensionTotal,
  idiomPassed,
  idiomTotal,
  dialogueContinuityPassed,
  dialogueContinuityTotal,
  toneAdaptPassed,
  toneAdaptTotal,
  unknownAdmissionPassed,
  unknownAdmissionTotal,
  liveLlmExecuted = false,
  llmGenerationPassed = 0,
  llmGenerationTotal = 0,
}) {
  const intentPct = comprehensionTotal > 0 ? (comprehensionPassed / comprehensionTotal) * 100 : 0;
  const intentScore = Number(((intentPct / 100) * RUBRIC_WEIGHTS.intent_and_meaning).toFixed(2));

  const dialectPct = idiomTotal > 0 ? (idiomPassed / idiomTotal) * 100 : 0;
  const dialectScore = Number(((dialectPct / 100) * RUBRIC_WEIGHTS.dialect_and_idioms).toFixed(2));

  const contPct = dialogueContinuityTotal > 0 ? (dialogueContinuityPassed / dialogueContinuityTotal) * 100 : 0;
  const contScore = Number(((contPct / 100) * RUBRIC_WEIGHTS.dialogue_continuity).toFixed(2));

  const tonePct = toneAdaptTotal > 0 ? (toneAdaptPassed / toneAdaptTotal) * 100 : 0;
  const toneScore = Number(((tonePct / 100) * RUBRIC_WEIGHTS.tone_adaptation).toFixed(2));

  const unkPct = unknownAdmissionTotal > 0 ? (unknownAdmissionPassed / unknownAdmissionTotal) * 100 : 0;
  const unkScore = Number(((unkPct / 100) * RUBRIC_WEIGHTS.unknown_admission).toFixed(2));

  // Naturalness (20) and Answer Accuracy (15) require real GGUF LLM evaluation
  let naturalnessScore = null;
  let accuracyScore = null;
  let totalCertifiedScore = null;
  let certificationStatus = 'PENDING_GGUF_GENERATION_EVAL';

  if (liveLlmExecuted && llmGenerationTotal > 0) {
    const genRatio = llmGenerationPassed / llmGenerationTotal;
    naturalnessScore = Number((genRatio * RUBRIC_WEIGHTS.language_naturalness).toFixed(2));
    accuracyScore = Number((genRatio * RUBRIC_WEIGHTS.answer_accuracy).toFixed(2));
    totalCertifiedScore = Number(
      (intentScore + naturalnessScore + contScore + dialectScore + accuracyScore + toneScore + unkScore).toFixed(2)
    );
    const meetsGate = totalCertifiedScore >= 85 && intentPct >= 90;
    certificationStatus = meetsGate ? 'CERTIFIED_PASS' : 'NEEDS_TRAINING_BELOW_GATE';
  }

  const nluLayerSubtotal = Number((intentScore + contScore + dialectScore + toneScore + unkScore).toFixed(2));

  return {
    code,
    rubric_breakdown: {
      intent_and_meaning_20: intentScore,
      language_naturalness_20: naturalnessScore,
      dialogue_continuity_15: contScore,
      dialect_and_idioms_15: dialectScore,
      answer_accuracy_15: accuracyScore,
      tone_adaptation_10: toneScore,
      unknown_admission_5: unkScore,
    },
    nlu_layer_measured_score_out_of_65: nluLayerSubtotal,
    intent_accuracy_pct: Number(intentPct.toFixed(2)),
    total_certified_score_100: totalCertifiedScore,
    live_llm_executed: liveLlmExecuted,
    certification_status: certificationStatus,
  };
}
