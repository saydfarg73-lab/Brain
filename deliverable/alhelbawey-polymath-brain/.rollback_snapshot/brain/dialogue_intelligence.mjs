/**
 * Layer 3: Dialogue Intelligence
 * - Intent classification
 * - Slot extraction across turns so the brain NEVER repeats answered questions
 * - Context continuity & conversation compaction
 */

export class DialogueIntelligence {
  constructor() {
    this.sessions = new Map();
  }

  getOrCreateSession(sessionId = 'default') {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, {
        session_id: sessionId,
        turns: [],
        resolved_slots: {},
        asked_questions: new Set(),
        active_topic: null,
      });
    }
    return this.sessions.get(sessionId);
  }

  extractSlotsFromMessage(text, existingSlots = {}) {
    const slots = { ...existingSlots };
    const input = String(text || '');

    // Jurisdiction / country detection
    if (/مصر|القانون المصري|المدني المصري|مصري/i.test(input)) slots.jurisdiction = 'Egypt';
    else if (/السعودية|النظام السعودي|الرياض/i.test(input)) slots.jurisdiction = 'Saudi Arabia';
    else if (/الإمارات|دبي|أبوظبي/i.test(input)) slots.jurisdiction = 'UAE';
    else if (/المغرب|الدار البيضاء|المغربي/i.test(input)) slots.jurisdiction = 'Morocco';
    else if (/العراق|بغداد/i.test(input)) slots.jurisdiction = 'Iraq';
    else if (/السودان|الخرطوم/i.test(input)) slots.jurisdiction = 'Sudan';

    // Contract / case type
    if (/عقد إيجار|إيجار|مستأجر|مؤجر/i.test(input)) slots.legal_subject = 'Lease Contract';
    else if (/عقد عمل|فصل تعسفي|مكافأة نهاية|عامل/i.test(input)) slots.legal_subject = 'Labor Law';
    else if (/عقد بيع|ملكية|تسجيل عقار/i.test(input)) slots.legal_subject = 'Sale & Property';
    else if (/شركة|مساهمة|تأسيس|تجاري/i.test(input)) slots.legal_subject = 'Commercial / Corporate';

    // User name extraction (Arabic & English)
    const nameMatchAr = input.match(/(?:اسمي|أنا اسمي|اسمي هو)\s+([\u0600-\u06FF]{2,20})/);
    const nameMatchEn = input.match(/(?:my name is|i am|call me)\s+([A-Z][a-z]{1,20})/i);
    if (nameMatchAr) slots.user_name = nameMatchAr[1];
    else if (nameMatchEn) slots.user_name = nameMatchEn[1];

    // Monetary amount extraction
    const amountMatch = input.match(/(\d[\d,.]*)\s*(جنيه|ريال|درهم|دولار|يورو|EGP|SAR|AED|USD|EUR)/i);
    if (amountMatch) {
      slots.amount = `${amountMatch[1]} ${amountMatch[2]}`;
    }

    // Duration extraction
    const durationMatch = input.match(/(\d+)\s*(يوم|أيام|شهر|شهور|أشهر|سنة|سنوات|days|months|years)/i);
    if (durationMatch) {
      slots.duration = `${durationMatch[1]} ${durationMatch[2]}`;
    }

    return slots;
  }

  classifyIntent(text) {
    const input = String(text || '').trim();
    if (/^(مرحبا|أهلا|السلام عليكم|ازيك|شلونك|كيفك|hello|hi|bonjour)/i.test(input) && input.length < 40) {
      return 'greeting';
    }
    if (/ترجم|translate|traduire|übersetzen/i.test(input)) return 'translation';
    if (/قارن|الفرق بين|compare|versus|\bvs\b/i.test(input)) return 'comparison';
    if (/احسب|معادلة|نسبة|كم يساوي|calculate|solve|equation/i.test(input)) return 'calculation_reasoning';
    if (/تذكر|احفظ|سجل في الذاكرة|remember|save fact/i.test(input)) return 'memory_write';
    if (/ماذا قلت|ما اسمي|تتذكر|من كلامي السابق|what did i say|my name/i.test(input)) return 'memory_recall';
    if (/عقد|قانون|مادة|دعوى|محكمة|تعويض|إيجار|legal|statute|contract/i.test(input)) return 'legal_consultation';
    return 'general_inquiry';
  }

  processTurn(sessionId, userMessage, history = []) {
    const session = this.getOrCreateSession(sessionId);

    // Sync any external history turns passed in stateless HTTP requests
    if (Array.isArray(history) && history.length > 0 && session.turns.length === 0) {
      for (const h of history) {
        if (h.role === 'user') {
          session.resolved_slots = this.extractSlotsFromMessage(h.content, session.resolved_slots);
        }
        session.turns.push({ role: h.role, content: h.content, ts: new Date().toISOString() });
      }
    }

    session.resolved_slots = this.extractSlotsFromMessage(userMessage, session.resolved_slots);
    const intent = this.classifyIntent(userMessage);
    session.active_topic = intent;

    const alreadyAnsweredKeys = Object.keys(session.resolved_slots);
    const missingForLegal =
      intent === 'legal_consultation'
        ? ['jurisdiction', 'legal_subject'].filter((k) => !session.resolved_slots[k])
        : [];

    // Filter out any clarifying questions for slots already answered
    const nonRedundantClarifications = missingForLegal.filter((slot) => !session.asked_questions.has(slot));

    session.turns.push({
      role: 'user',
      content: userMessage,
      intent,
      ts: new Date().toISOString(),
    });

    return {
      session_id: sessionId,
      turn_count: session.turns.length,
      intent,
      resolved_slots: { ...session.resolved_slots },
      already_answered_keys: alreadyAnsweredKeys,
      non_redundant_clarifications: nonRedundantClarifications,
      recent_context: session.turns.slice(-6),
    };
  }

  recordAssistantTurn(sessionId, assistantContent, askedSlots = []) {
    const session = this.getOrCreateSession(sessionId);
    for (const s of askedSlots) session.asked_questions.add(s);
    session.turns.push({
      role: 'assistant',
      content: assistantContent,
      ts: new Date().toISOString(),
    });
  }
}
