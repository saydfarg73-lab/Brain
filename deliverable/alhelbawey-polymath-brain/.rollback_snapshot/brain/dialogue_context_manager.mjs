/**
 * Dialogue Context Manager (brain/dialogue_context_manager.mjs)
 * Manages multi-turn topic stack, topic transitions, returning to earlier topics,
 * user corrections of earlier facts, and zero-repetition slot memory.
 */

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
    if (/استثمار|أسهم|تضخم|npv|تمويل|ميزانية/i.test(q)) return 'finance_economics';
    if (/صحة|دواء|ضغط|صداع|طبيب|أعراض/i.test(q)) return 'medical_inquiry';
    if (/احسب|نسبة|معادلة|10%|15%/i.test(q)) return 'mathematics_calc';
    if (/ترجم|translate/i.test(q)) return 'translation';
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

  extractSlotsAndCorrections(text, session) {
    const q = String(text || '');
    const isCorrection = /تصحيح|تعديل|أقصد|لا أقصد|غلطت|مش\s+\d+|ليس\s+\d+|actually|correction|i meant/i.test(q);
    const updates = {};

    if (/مصر|مصري|القاهرة/i.test(q)) updates.jurisdiction = 'Egypt';
    else if (/السعودية|الرياض|جدة/i.test(q)) updates.jurisdiction = 'Saudi Arabia';
    else if (/الإمارات|دبي|أبوظبي/i.test(q)) updates.jurisdiction = 'UAE';
    else if (/الكويت/i.test(q)) updates.jurisdiction = 'Kuwait';
    else if (/المغرب|الرباط|الدار البيضاء/i.test(q)) updates.jurisdiction = 'Morocco';
    else if (/العراق|بغداد/i.test(q)) updates.jurisdiction = 'Iraq';
    else if (/السودان|الخرطوم/i.test(q)) updates.jurisdiction = 'Sudan';

    // Capture revised amounts explicitly ("مش 5000 ده 8500 جنيه" -> take the last/corrected number)
    const correctedAmount = q.match(/(?:بل|إنما|ده|هو|أقصد|to|actually)\s+(\d[\d,.]*)\s*(جنيه|ريال|درهم|دينار|ليرة|شيكل|دولار|يورو|EGP|SAR|AED|KWD|BHD|OMR|QAR|IQD|JOD|MAD|DZD|TND|LYD|SDG|USD|EUR)?/i);
    const allAmounts = [...q.matchAll(/(\d[\d,.]*)\s*(جنيه|ريال|درهم|دينار|ليرة|شيكل|دولار|يورو|EGP|SAR|AED|KWD|BHD|OMR|QAR|IQD|JOD|MAD|DZD|TND|LYD|SDG|USD|EUR)/gi)];
    if (isCorrection && correctedAmount) {
      const currency = correctedAmount[2] || (allAmounts[allAmounts.length - 1]?.[2]) || '';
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

    const appliedCorrections = [];
    for (const [k, v] of Object.entries(updates)) {
      if (session.resolved_slots[k] && session.resolved_slots[k] !== v) {
        appliedCorrections.push({ slot: k, old_value: session.resolved_slots[k], new_value: v, ts: new Date().toISOString() });
        session.correction_history.push({ slot: k, old_value: session.resolved_slots[k], new_value: v });
      }
      session.resolved_slots[k] = v;
    }

    return { is_correction: isCorrection || appliedCorrections.length > 0, applied_corrections: appliedCorrections };
  }

  updateContext(sessionId, userMessage) {
    const session = this.getSession(sessionId);
    const returnCheck = this.isReturningToEarlierTopic(userMessage, session);
    const newTopic = this.detectTopicLabel(userMessage);

    let topicTransition = { transitioned: false, from: session.active_topic, to: session.active_topic, returned_to_prior: false };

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
    }

    const correctionInfo = this.extractSlotsAndCorrections(userMessage, session);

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
      topic_transition: topicTransition,
      resolved_slots: { ...session.resolved_slots },
      correction_info: correctionInfo,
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
