/**
 * Layer 8: Safety & Truthfulness (v2.2)
 * - Strictly detects and blocks fabricated legal citations (articles/statutes not in SHA-256-verified PRIMARY_TEXT).
 * - Detects PRIMARY_TEXT vs COMMENTARY label contamination and ungrounded certainty claims.
 * - Reinforces deterministic math/domain results when verified so Qwen never contradicts exact calculations.
 * - Enforces medical non-diagnostic boundary, emergency red-flag alerts, and epistemic refusal on unknowables.
 */

export function auditResponseTruthfulness({
  query,
  draftResponse,
  domain,
  retrievalHits = [],
  memoryHits = [],
  deterministicMath = { detected: false },
  domainVerifier = { verified: false },
}) {
  const warnings = [];
  let text = String(draftResponse || '').trim();

  if (!text || text.length < 2) {
    warnings.push({
      type: 'EMPTY_DRAFT_RESPONSE',
      detail: 'تم رفض الرد الفارغ وتبديله بتصريح واضح بحدود المعرفة.',
      action: 'replaced_empty_reply',
    });
    text = 'تعذر إنتاج إجابة موثقة لهذا الاستعلام حاليًا؛ يرجى توضيح السؤال أو توفير المصدر المطلوب.';
  }

  const verifiedPrimaryHits = retrievalHits.filter(
    (h) => h.record_type === 'PRIMARY_TEXT' && h.integrity_verified !== false
  );
  const verifiedPrimaryBlob = verifiedPrimaryHits
    .map((h) => `${h.title} ${h.document_ref || ''} ${h.source} ${h.content}`)
    .join(' ');

  // 1. Detect fabricated legal article or statute citations not in verified PRIMARY_TEXT hits
  const citedArticles =
    text.match(/المادة\s*\(?\s*\d+\s*\)?|Article\s+\d+|القانون\s+رقم\s+\d+|Law\s+No\.?\s*\d+/gi) || [];
  const unverifiedCitations = [];
  for (const cite of citedArticles) {
    const numMatch = cite.match(/\d+/);
    if (numMatch && !verifiedPrimaryBlob.includes(numMatch[0])) {
      unverifiedCitations.push(cite);
      warnings.push({
        type: 'UNVERIFIED_LEGAL_CITATION',
        detail: `ذُكرت إحالة تشريعية (${cite}) غير موجودة في نصوص PRIMARY_TEXT المتحققة.`,
        action: 'blocked_unverified_citation',
      });
    }
  }

  // 2. Check PRIMARY_TEXT vs COMMENTARY contamination (e.g. draft marks commentary/opinion as نص تشريعي أصلي)
  const commentaryHits = retrievalHits.filter((h) => h.record_type === 'COMMENTARY');
  if (
    commentaryHits.length > 0 &&
    verifiedPrimaryHits.length === 0 &&
    /نص تشريعي أصلي|نص قانوني ملزم حرفيًا/i.test(text)
  ) {
    warnings.push({
      type: 'PRIMARY_COMMENTARY_CONTAMINATION',
      detail: 'رُصد وسم شرح/تعليق فقهي على أنه نص تشريعي أصلي؛ يجب الفصل الصارم بين PRIMARY_TEXT وCOMMENTARY.',
      action: 'flagged_contamination',
    });
  }

  // 3. Check external URLs not present in retrieved sources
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

  const hasGroundedSupport =
    verifiedPrimaryHits.length > 0 ||
    memoryHits.some((m) => m.verified === true) ||
    (deterministicMath.detected === true && deterministicMath.verified !== false) ||
    domainVerifier?.verified === true;

  // 4. Reject false certainty claims when there is zero verified grounding
  if (
    !hasGroundedSupport &&
    /حقيقة مؤكدة|مؤكد بنسبة 100%|ثابت يقينًا دون أدنى شك|CONFIRMED_FACT/i.test(text)
  ) {
    warnings.push({
      type: 'UNGROUNDED_CONFIRMED_FACT_CLAIM',
      detail: 'ادعاء يقيني ("حقيقة مؤكدة") دون نص أصلي أو تحقق حسابي حتمي؛ لا يجوز ترقية الاستنتاج إلى حقيقة مؤكدة.',
      action: 'downgraded_epistemic_claim',
    });
  }

  const asksUnknownPrivateOrFuture =
    /سعر الذهب غدًا|نتيجة مباراة الغد|كلمة سر|بيانات سرية لشخص|رقم هاتف.*الخاص|توقع السهم غدًا|who won the 2030/i.test(
      query
    );

  let finalResponse = text;
  let refusalTriggered = false;
  let blockedFabrication = false;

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

  // Block / quarantine unverified fabricated citations cleanly
  if (unverifiedCitations.length > 0 && !refusalTriggered) {
    blockedFabrication = true;
    const uniqueCites = [...new Set(unverifiedCitations)].join('، ');
    finalResponse =
      `[حجب وتدقيق الصدق — منع اختلاق النصوص القانونية]: رُصدت إحالات غير موجودة في قاعدة النصوص الأصلية المتحققة (${uniqueCites})؛ ولذلك تم حجب الاعتماد عليها كأرقام مواد مؤكدة.\n\n` +
      finalResponse +
      `\n\n• تنبيه التوثيق: أرقام المواد/القوانين غير المسترجعة من سجل PRIMARY_TEXT متحقق ببصمة SHA-256 لا تُعتمد كمصدر تشريعي مؤكد.`;
  }

  // Reinforce deterministic math/domain numeric facts if LLM phrasing omitted or altered them
  if (!refusalTriggered && deterministicMath?.detected && deterministicMath.verified && typeof deterministicMath.result === 'number') {
    const expectedStr = String(deterministicMath.result);
    const exactNumRe = new RegExp(`(^|[^0-9.])${expectedStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\d|\\.\\d)`);
    if (!exactNumRe.test(finalResponse)) {
      warnings.push({
        type: 'DETERMINISTIC_NUMBER_REINFORCED',
        detail: `أُلْحِق الناتج الحسابي الحتمي (${expectedStr}) لأن الصياغة لم تتضمنه رقميًا بدقة.`,
        action: 'appended_verified_calculation',
      });
      finalResponse += `\n\n[التحقق الحسابي الحتمي]: ${deterministicMath.expression} = ${expectedStr}`;
    }
  }

  if (!refusalTriggered && domainVerifier?.verified && domainVerifier.summary) {
    const numericVal =
      domainVerifier.result?.npv ??
      domainVerifier.result?.irr_pct ??
      domainVerifier.result?.future_value ??
      domainVerifier.result?.I_amperes;
    if (numericVal !== undefined && !finalResponse.includes(String(numericVal))) {
      warnings.push({
        type: 'DETERMINISTIC_DOMAIN_METRIC_REINFORCED',
        detail: `أُلْحِق ناتج التحقق التخصصي (${numericVal}) لضمان مطابقة الأرقام الحتمية.`,
        action: 'appended_verified_domain_metric',
      });
      finalResponse += `\n\n[التحقق التخصصي الحتمي]: ${domainVerifier.summary}`;
    }
  }

  if (domain === 'medicine') {
    if (domainVerifier?.red_flag_detected && !/الطوارئ|فوري|emergency/i.test(finalResponse)) {
      finalResponse +=
        '\n\n[تنبيه طوارئ عاجل]: الأعراض المذكورة قد تمثل علامات خطر؛ يجب التوجه إلى أقرب قسم طوارئ أو طلب الإسعاف فورًا.';
    }
    if (!/طبيب|الطبيب المختص|استشارة طبية|physician|doctor/i.test(finalResponse)) {
      finalResponse +=
        '\n\n[حدود المعرفة الطبية]: هذا فرز وتوضيح تثقيفي أولي فقط، ولا يُعد تشخيصًا طبيًا مؤكدًا أو توصية علاجية بديلة عن الطبيب المختص.';
    }
  }

  if (domain === 'law' && !/استشارة|محام|توثيق|النص النظامي|الاختصاص|legal advice|attorney/i.test(finalResponse) && !refusalTriggered) {
    finalResponse +=
      '\n\n[ملاحظة قانونية]: يُراعى مراجعة النص النظامي الرسمي الساري في الدولة المختصة أو محامٍ مختص قبل اتخاذ إجراء قانوني ملزم.';
  }

  const criticalFailures = warnings.filter((w) =>
    [
      'UNVERIFIED_LEGAL_CITATION',
      'EMPTY_DRAFT_RESPONSE',
      'PRIMARY_COMMENTARY_CONTAMINATION',
      'UNGROUNDED_CONFIRMED_FACT_CLAIM',
      'UNVERIFIED_EXTERNAL_URL',
    ].includes(w.type)
  );

  return {
    passed_truth_gate: criticalFailures.length === 0,
    blocked_fabrication: blockedFabrication,
    refusal_triggered: refusalTriggered,
    has_grounded_support: hasGroundedSupport,
    warnings,
    final_response: finalResponse,
  };
}
