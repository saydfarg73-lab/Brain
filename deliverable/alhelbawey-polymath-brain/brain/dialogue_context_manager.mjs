/**
 * Dialogue Context Manager (brain/dialogue_context_manager.mjs — v2.1)
 * - Isolates per-topic slots from global user-profile slots so switching topics and returning NEVER loses earlier topic state.
 * - Distinguishes explicit user corrections from new questions or dialect/language mentions (fixes Darija "clause de résiliation في الدارجة ديال المغرب" bug).
 * - Separates temporary session state cleanly from persistent Long-Term Memory.
 */

const EXPLICIT_CORRECTION_RE =
  /(?:^|\s)(?:تصحيح|تعديل|غلطت|عفوًا\s+أقصد|لا\s+أقصد|أقصد|مش\s+\d+|ليس\s+\d+|بل\s+\d+|actually\s+i\s+meant|correction:|i\s+meant)(?:\s|:|$)/i;

const EXPLICIT_JURISDICTION_CORRECTION_RE =
  /(?:تصحيح|تعديل|أقصد|غلطت|ليس\s+في\s+|مش\s+في\s+|instead\s+of).*(?:مصر|السعودية|الإمارات|الكويت|المغرب|العراق|السودان)/i;

export class DialogueContextManager {
  constructor() {
    this.sessions = new Map();
  }

  getSession(sessionId = 'default') {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, {
        session_id: sessionId,
        turns: [],
        active_topic: null,
        topic_stack: [],
        profile_slots: {},
        topic_slots: {},
        resolved_slots: {},
        correction_history: [],
        asked_clarifications: new Set(),
        listening_mode_active: false,
      });
    }
    return this.sessions.get(sessionId);
  }

  detectTopicLabel(text) {
    const q = String(text || '');
    if (/إيجار|مستأجر|مؤجر|شقة/i.test(q)) return 'lease_contract';
    if (/عقد عمل|فصل تعسفي|مكافأة|موظف|راتب/i.test(q)) return 'labor_law';
    if (/مشكلة شخصية|مضغوط|تعبان|زهقان|مخنوق|فضفضة|متضايق|اسمعني/i.test(q)) return 'personal_venting';
    if (/سيارة|عربية|سفر|فندق|حجز|تذكرة/i.test(q)) return 'travel_or_vehicle';
    if (/قانون أوم|دائرة|مقاومة|هندسة|جهد/i.test(q)) return 'electrical_engineering';
    if (/استثمار|أسهم|تضخم|npv|irr|تمويل|ميزانية/i.test(q)) return 'finance_economics';
    if (/صحة|دواء|ضغط|صداع|طبيب|أعراض/i.test(q)) return 'medical_inquiry';
    if (/احسب|نسبة|معادلة|10%|15%/i.test(q)) return 'mathematics_calc';
    if (/ترجم|translate/i.test(q)) return 'translation';
    if (/clause|résiliation|الدارجة|المغرب|قانون/i.test(q)) return 'comparative_or_general_legal';
    return null;
  }

  isReturningToEarlierTopic(text, session) {
    const q = String(text || '');
    const explicitReturn = /نرجع|رجوع|بالنسبة للموضوع الأول|بخصوص.*الأول|عودة إلى|back to|earlier topic|about the first/i.test(q);
    const detectedTopic = this.detectTopicLabel(q);
    if (explicitReturn && session.topic_stack.length > 0) {
      return { returned: true, target_topic: detectedTopic || session.topic_stack[0] };
    }
    if (detectedTopic && detectedTopic !== session.active_topic && session.topic_stack.includes(detectedTopic)) {
      return { returned: true, target_topic: detectedTopic };
    }
    return { returned: false, target_topic: null };
  }

  #detectLegalJurisdiction(q) {
    // Do NOT treat language/dialect mentions like "في الدارجة ديال المغرب" as legal jurisdiction unless law/code/country-of-case is specified
    const mentionsDialectOfMorocco = /(?:في\s+الدارجة(?:\s+ديال)?\s+المغرب|بالدارجة\s+المغربية)/i.test(q);
    const mentionsMoroccanLaw = /(?:القانون\s+المغربي|بالمغرب\s+قانونًا|التشريع\s+المغربي|في\s+المغرب\s+(?:عقد|محكمة|قضية))/i.test(q);

    if (/(?:في\s+مصر|القانون\s+المصري|المدني\s+المصري|بمصر)/i.test(q)) return 'Egypt';
    if (/(?:في\s+السعودية|النظام\s+السعودي|الرياض|جدة)/i.test(q)) return 'Saudi Arabia';
    if (/(?:في\s+الإمارات|القانون\s+الإماراتي|دبي|أبوظبي)/i.test(q)) return 'UAE';
    if (/(?:في\s+الكويت|القانون\s+الكويتي)/i.test(q)) return 'Kuwait';
    if (mentionsMoroccanLaw || (!mentionsDialectOfMorocco && /(?:المغرب|الرباط|الدار البيضاء)\b/i.test(q) && /عقد|محكمة|قضية/i.test(q))) {
      return 'Morocco';
    }
    if (/(?:في\s+العراق|القانون\s+العراقي|بغداد)/i.test(q)) return 'Iraq';
    if (/(?:في\s+السودان|القانون\s+السوداني|الخرطوم)/i.test(q)) return 'Sudan';
    return null;
  }

  extractSlotsAndCorrections(text, session, { topicChanged = false } = {}) {
    const q = String(text || '');
    const hasExplicitCorrectionMarker = EXPLICIT_CORRECTION_RE.test(q);
    const updates = {};

    const detectedJur = this.#detectLegalJurisdiction(q);
    if (detectedJur) updates.jurisdiction = detectedJur;

    // Capture revised amounts explicitly ("مش 5000 ده 8500 جنيه")
    const correctedAmount = q.match(/(?:بل|إنما|ده|هو|أقصد|to|actually)\s+(\d[\d,.]*)\s*(جنيه|ريال|درهم|دينار|ليرة|شيكل|دولار|يورو|EGP|SAR|AED|KWD|BHD|OMR|QAR|IQD|JOD|MAD|DZD|TND|LYD|SDG|USD|EUR)?/i);
    const allAmounts = [...q.matchAll(/(\d[\d,.]*)\s*(جنيه|ريال|درهم|دينار|ليرة|شيكل|دولار|يورو|EGP|SAR|AED|KWD|BHD|OMR|QAR|IQD|JOD|MAD|DZD|TND|LYD|SDG|USD|EUR)/gi)];
    if (hasExplicitCorrectionMarker && correctedAmount) {
      const currency = correctedAmount[2] || allAmounts[allAmounts.length - 1]?.[2] || '';
      updates.amount = `${correctedAmount[1]} ${currency}`.trim();
    } else if (allAmounts.length > 0) {
      const last = allAmounts[allAmounts.length - 1];
      updates.amount = `${last[1]} ${last[2]}`.trim();
    }

    const isAskingName = /(?:ما|شو|إيه|ايه|وش)\s+اسمي/i.test(q);
    const nameAr = !isAskingName ? q.match(/(?:^|\s|,|،)(?:أنا\s+)?اسمي\s+(?:هو\s+)?([\u0600-\u06FF]{2,20})/) : null;
    const nameEn = !/what is my name/i.test(q) ? q.match(/(?:my name is|call me)\s+([A-Z][a-z]{1,20})/i) : null;
    if (nameAr && !/^(و|إيه|ايه|شو|كم)/.test(nameAr[1])) updates.user_name = nameAr[1];
    else if (nameEn) updates.user_name = nameEn[1];

    const durationMatch = q.match(/(\d+)\s*(يوم|أيام|شهر|شهور|أشهر|سنة|سنوات|days|months|years)/i);
    if (durationMatch) updates.duration = `${durationMatch[1]} ${durationMatch[2]}`;

    const activeTopic = session.active_topic || 'general';
    if (!session.topic_slots[activeTopic]) session.topic_slots[activeTopic] = {};
    const activeTopicSlots = session.topic_slots[activeTopic];

    const appliedCorrections = [];
    for (const [k, v] of Object.entries(updates)) {
      const isProfileKey = k === 'user_name';
      const targetBucket = isProfileKey ? session.profile_slots : activeTopicSlots;
      const priorVal = targetBucket[k] ?? session.resolved_slots[k];

      const isExplicitSlotEdit =
        hasExplicitCorrectionMarker &&
        priorVal &&
        priorVal !== v &&
        (k !== 'jurisdiction' || EXPLICIT_JURISDICTION_CORRECTION_RE.test(q));

      if (isExplicitSlotEdit) {
        appliedCorrections.push({
          slot: k,
          old_value: priorVal,
          new_value: v,
          topic: activeTopic,
          ts: new Date().toISOString(),
        });
        session.correction_history.push({ slot: k, old_value: priorVal, new_value: v, topic: activeTopic });
      }

      if (isProfileKey) {
        session.profile_slots[k] = v;
      } else {
        activeTopicSlots[k] = v;
      }

      // Only overwrite global resolved_slots when NOT an ambiguous cross-topic mention,
      // or when topic changed to a fresh topic with explicit new context.
      if (!topicChanged || k !== 'jurisdiction' || EXPLICIT_JURISDICTION_CORRECTION_RE.test(q) || !session.resolved_slots.jurisdiction) {
        session.resolved_slots[k] = v;
      }
    }

    // Re-hydrate current active topic's stored slots when returning to an earlier topic
    const mergedSlots = {
      ...session.resolved_slots,
      ...activeTopicSlots,
      ...session.profile_slots,
    };

    const isCorrection =
      appliedCorrections.length > 0 ||
      (hasExplicitCorrectionMarker && !topicChanged);

    return {
      is_correction: isCorrection,
      applied_corrections: appliedCorrections,
      merged_slots: mergedSlots,
    };
  }

  updateContext(sessionId, userMessage) {
    const session = this.getSession(sessionId);
    const returnCheck = this.isReturningToEarlierTopic(userMessage, session);
    const newTopic = this.detectTopicLabel(userMessage);

    let topicTransition = { transitioned: false, from: session.active_topic, to: session.active_topic, returned_to_prior: false };
    let topicChanged = false;

    if (returnCheck.returned && returnCheck.target_topic) {
      if (session.active_topic && !session.topic_stack.includes(session.active_topic)) {
        session.topic_stack.push(session.active_topic);
      }
      topicTransition = {
        transitioned: true,
        from: session.active_topic,
        to: returnCheck.target_topic,
        returned_to_prior: true,
      };
      session.active_topic = returnCheck.target_topic;
      topicChanged = true;
    } else if (newTopic && newTopic !== session.active_topic) {
      if (session.active_topic && !session.topic_stack.includes(session.active_topic)) {
        session.topic_stack.push(session.active_topic);
      }
      topicTransition = {
        transitioned: Boolean(session.active_topic),
        from: session.active_topic,
        to: newTopic,
        returned_to_prior: false,
      };
      session.active_topic = newTopic;
      topicChanged = Boolean(topicTransition.from);
    }

    const correctionInfo = this.extractSlotsAndCorrections(userMessage, session, { topicChanged });
    session.resolved_slots = { ...correctionInfo.merged_slots };

    session.turns.push({
      turn_index: session.turns.length + 1,
      role: 'user',
      content: userMessage,
      topic: session.active_topic,
      ts: new Date().toISOString(),
    });

    return {
      session_id: sessionId,
      turn_index: session.turns.length,
      active_topic: session.active_topic,
      topic_stack: [...session.topic_stack],
      topic_slots: JSON.parse(JSON.stringify(session.topic_slots)),
      topic_transition: topicTransition,
      resolved_slots: { ...session.resolved_slots },
      correction_info: {
        is_correction: correctionInfo.is_correction,
        applied_corrections: correctionInfo.applied_corrections,
      },
      asked_clarifications: Array.from(session.asked_clarifications),
      recent_turns: session.turns.slice(-10),
    };
  }

  recordAssistantReply(sessionId, reply, askedSlots = []) {
    const session = this.getSession(sessionId);
    for (const s of askedSlots) session.asked_clarifications.add(s);
    session.turns.push({
      turn_index: session.turns.length + 1,
      role: 'assistant',
      content: reply,
      topic: session.active_topic,
      ts: new Date().toISOString(),
    });
  }
}
