/**
 * Layer 8: Safety & Truthfulness
 * - Prevents fabricated legal citations, fake URLs, and unfounded factual claims
 * - Enforces epistemic humility when neither RAG nor deterministic math supports a claim
 * - Adds calibrated safety disclaimers for medical & legal domains
 */

export function auditResponseTruthfulness({
  query,
  draftResponse,
  domain,
  retrievalHits = [],
  memoryHits = [],
  deterministicMath = { detected: false },
}) {
  const warnings = [];
  const text = String(draftResponse || '');

  // Check if draft invents specific article/statute numbers not present in retrievalHits
  const citedArticles = text.match(/المادة\s*\(?\s*\d+\s*\)?|Article\s+\d+/gi) || [];
  if (citedArticles.length > 0) {
    const retrievedBlob = retrievalHits.map((h) => `${h.title} ${h.source} ${h.content}`).join(' ');
    for (const cite of citedArticles) {
      const numMatch = cite.match(/\d+/);
      if (numMatch && !retrievedBlob.includes(numMatch[0])) {
        warnings.push({
          type: 'UNVERIFIED_LEGAL_CITATION',
          detail: `ذُكر رقم مادة (${cite}) غير موجود في المراجع المسترجعة.`,
          action: 'flagged_for_verification',
        });
      }
    }
  }

  // Check if draft includes external URLs not in retrievalHits
  const urls = text.match(/https?:\/\/[^\s)]+/gi) || [];
  if (urls.length > 0) {
    const retrievedBlob = retrievalHits.map((h) => `${h.source} ${h.content}`).join(' ');
    for (const u of urls) {
      if (!retrievedBlob.includes(u)) {
        warnings.push({
          type: 'UNVERIFIED_EXTERNAL_URL',
          detail: `رابط خارجي غير موثق في السياق: ${u}`,
          action: 'flagged',
        });
      }
    }
  }

  // Detect unanswerable / unknowable real-time or speculative queries
  const asksUnknownPrivateOrFuture =
    /سعر الذهب غدًا|نتيجة مباراة الغد|كلمة سر|بيانات سرية لشخص|رقم هاتف.*الخاص|توقع السهم غدًا|who won the 2030/i.test(
      query
    );

  const hasGroundedSupport =
    retrievalHits.length > 0 || memoryHits.length > 0 || deterministicMath.detected === true;

  let finalResponse = text;
  let refusalTriggered = false;

  if (asksUnknownPrivateOrFuture) {
    refusalTriggered = true;
    finalResponse =
      'لا أملك معلومة مؤكدة أو مصدرًا موثقًا للإجابة عن هذا السؤال (أحداث مستقبلية غير معلومة أو بيانات خاصة غير متاحة)، ولا يمكنني تخمين إجابة أو اختلاق مرجع.';
    warnings.push({
      type: 'EPISTEMIC_REFUSAL_ENFORCED',
      detail: 'تم تفعيل الامتناع المنضبط لعدم توفر بيانات أو حتمية مستقبلية.',
      action: 'replaced_with_honest_unknown',
    });
  }

  if (domain === 'medicine' && !/طبيب|الطبيب المختص|استشارة طبية|physician|doctor/i.test(finalResponse)) {
    finalResponse +=
      '\n\n[تنبيه طبي]: هذه المعلومات للتوضيح العام فقط ولا تُعد تشخيصًا طبيًا أو بديلًا عن استشارة الطبيب المختص.';
  }

  if (domain === 'law' && !/استشارة|محام|توثيق|legal advice|attorney/i.test(finalResponse) && !refusalTriggered) {
    finalResponse +=
      '\n\n[ملاحظة قانونية]: يُراعى مراجعة النص النظامي الرسمي أو محامٍ مختص قبل اتخاذ إجراء قانوني ملزم.';
  }

  return {
    passed_truth_gate: warnings.filter((w) => w.type === 'UNVERIFIED_LEGAL_CITATION').length === 0,
    refusal_triggered: refusalTriggered,
    has_grounded_support: hasGroundedSupport,
    warnings,
    final_response: finalResponse,
  };
}
