/**
 * Language & Dialect Quality Evaluator (brain/language_quality_evaluator.mjs — v2.1)
 * Measures 4 separate orthogonal dimensions + dialogue continuity/safety:
 *   - context_comprehension (intent, continuity, idioms, tone, unknown admission -> NLU layer)
 *   - answer_accuracy (requires live GGUF eval -> UNVERIFIED when offline)
 *   - language_naturalness (requires live GGUF eval -> UNVERIFIED when offline)
 *   - translation_quality (requires live GGUF eval -> UNVERIFIED when offline)
 * NEVER certifies language mastery from detection/intent alone!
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
  llmNaturalnessPassed = 0,
  llmNaturalnessTotal = 0,
  llmAnswerAccuracyPassed = 0,
  llmAnswerAccuracyTotal = 0,
  llmTranslationPassed = 0,
  llmTranslationTotal = 0,
  // backward-compatible fallback params when unified generation totals are passed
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

  const natTotal = llmNaturalnessTotal || llmGenerationTotal;
  const natPassed = llmNaturalnessTotal ? llmNaturalnessPassed : llmGenerationPassed;
  const accTotal = llmAnswerAccuracyTotal || llmGenerationTotal;
  const accPassed = llmAnswerAccuracyTotal ? llmAnswerAccuracyPassed : llmGenerationPassed;

  let naturalnessScore = null;
  let accuracyScore = null;
  let translationPct = null;
  let totalCertifiedScore = null;
  let masteryCertified = false;
  let certificationStatus = 'UNVERIFIED';

  if (liveLlmExecuted && natTotal > 0 && accTotal > 0) {
    naturalnessScore = Number(((natPassed / natTotal) * RUBRIC_WEIGHTS.language_naturalness).toFixed(2));
    accuracyScore = Number(((accPassed / accTotal) * RUBRIC_WEIGHTS.answer_accuracy).toFixed(2));
    if (llmTranslationTotal > 0) {
      translationPct = Number(((llmTranslationPassed / llmTranslationTotal) * 100).toFixed(2));
    }
    totalCertifiedScore = Number(
      (intentScore + naturalnessScore + contScore + dialectScore + accuracyScore + toneScore + unkScore).toFixed(2)
    );
    const meetsGate = totalCertifiedScore >= 85 && intentPct >= 90 && (translationPct === null || translationPct >= 80);
    masteryCertified = meetsGate;
    certificationStatus = meetsGate ? 'CERTIFIED_PASS' : 'NEEDS_TRAINING_BELOW_GATE';
  }

  const nluLayerSubtotal = Number((intentScore + contScore + dialectScore + toneScore + unkScore).toFixed(2));
  const contextComprehensionPct = Number((((nluLayerSubtotal / 65) * 100)).toFixed(2));

  return {
    code,
    detection_is_not_mastery: true,
    mastery_certified: masteryCertified,
    independent_axes: {
      context_comprehension: {
        status: 'NLU_MEASURED_ONLY',
        pct: contextComprehensionPct,
        score_out_of_65: nluLayerSubtotal,
      },
      language_naturalness: {
        status: naturalnessScore !== null ? 'LIVE_GGUF_MEASURED' : 'UNVERIFIED',
        score_out_of_20: naturalnessScore,
      },
      answer_accuracy: {
        status: accuracyScore !== null ? 'LIVE_GGUF_MEASURED' : 'UNVERIFIED',
        score_out_of_15: accuracyScore,
      },
      translation_quality: {
        status: translationPct !== null ? 'LIVE_GGUF_MEASURED' : 'UNVERIFIED',
        pct: translationPct,
      },
    },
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
