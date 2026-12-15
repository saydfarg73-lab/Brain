/**
 * Natural Dialogue Engine (brain/natural_dialogue_engine.mjs)
 * Implements all 10 interconnected conversational intelligence modules:
 * 1. Intent Understanding (question, inquiry, venting, listening_request, advice_request, execution_request, correction)
 * 2. Context Tracking
 * 3. Conversational Memory
 * 4. Turn Management
 * 5. Tone Adaptation
 * 6. Dialect Adaptation
 * 7. Clarification Intelligence
 * 8. Listening Mode (active listening without unsolicited solutions)
 * 9. Topic Transition
 * 10. Response Quality Control
 */
import { DialectIntelligence } from './dialect_intelligence.mjs';
import { DialogueContextManager } from './dialogue_context_manager.mjs';

export const DIALOGUE_INTENTS = {
  LISTENING_REQUEST: 'listening_request',
  VENTING: 'venting',
  ADVICE_REQUEST: 'advice_request',
  EXECUTION_REQUEST: 'execution_request',
  SINGLE_QUESTION_REQUEST: 'single_question_request',
  CORRECTION: 'correction',
  DIRECT_QUESTION: 'direct_question',
  INQUIRY: 'inquiry',
  MEMORY_RECALL: 'memory_recall',
  MEMORY_WRITE: 'memory_write',
  GREETING: 'greeting',
};

export class NaturalDialogueEngine {
  constructor() {
    this.dialects = new DialectIntelligence();
    this.context = new DialogueContextManager();
  }

  /**
   * 1. Intent Understanding
   */
  understandIntent(text, contextSnapshot) {
    const q = String(text || '').trim();

    if (/اسمعني بس|استمع لي فقط|بدون حلول|من غير حلول|من غير نصايح|just listen|don't give advice|no solutions/i.test(q)) {
      return DIALOGUE_INTENTS.LISTENING_REQUEST;
    }
    if (/مضغوط|مخنوق|تعبان نفسيًا|زهقت|متضايق جدًا|فضفضة|i feel overwhelmed|just venting/i.test(q)) {
      return DIALOGUE_INTENTS.VENTING;
    }
    if (/اسألني سؤال واحد|سؤال واحد محدد|ask me one question|only one question/i.test(q)) {
      return DIALOGUE_INTENTS.SINGLE_QUESTION_REQUEST;
    }
    if (contextSnapshot.correction_info?.is_correction) {
      return DIALOGUE_INTENTS.CORRECTION;
    }
    if (/تنصحني بإيه|إيه رأيك أعمل إيه|ماذا تنصح|should i|what do you advise|نصيحة/i.test(q)) {
      return DIALOGUE_INTENTS.ADVICE_REQUEST;
    }
    if (/اكتب لي|صغ لي|نفّذ|اعمل|احسب|تحسب|ترجم|حوّل|draft|calculate|translate|generate/i.test(q)) {
      return DIALOGUE_INTENTS.EXECUTION_REQUEST;
    }
    if (/ماذا قلت|ما اسمي|المبلغ الأخير|تتذكر|رجعني|what was|did i tell you/i.test(q)) {
      return DIALOGUE_INTENTS.MEMORY_RECALL;
    }
    if (/تذكر أن|احفظ أن|سجل عندك|remember that/i.test(q)) {
      return DIALOGUE_INTENTS.MEMORY_WRITE;
    }
    if (/^(مرحبا|أهلا|السلام عليكم|ازيك|إزيك|شلونك|كيفك|شكو ماكو|واش راك|hello|hi|bonjour|hola)\b/i.test(q) && q.length < 45) {
      return DIALOGUE_INTENTS.GREETING;
    }
    if (/(?:أريد|عايز|أبغى|أبغي|أبي|بدي|داير|بغيت|نحب|نبي|راني حاب)\s+(?:أفهم|أعرف)|عندي\s+صداع|ممكن أعرف/i.test(q)) {
      return DIALOGUE_INTENTS.INQUIRY;
    }
    if (/[؟?]|ما هو|ما هي|إيه|شو|وش|شنو|واش\s+كاين|why|what|how|comment|pourquoi/i.test(q)) {
      return DIALOGUE_INTENTS.DIRECT_QUESTION;
    }
    return DIALOGUE_INTENTS.INQUIRY;
  }

  /**
   * 5. Tone Adaptation
   */
  selectTone(intent, dialectAnalysis) {
    if (intent === DIALOGUE_INTENTS.LISTENING_REQUEST || intent === DIALOGUE_INTENTS.VENTING) {
      return { style: 'empathetic_listening', register: 'warm_calm', allow_solutions: false };
    }
    if (dialectAnalysis.primary_code === 'ar-MSA' || dialectAnalysis.primary_code === 'en' || dialectAnalysis.primary_code === 'fr') {
      return { style: 'structured_professional', register: 'formal_clear', allow_solutions: true };
    }
    return { style: 'natural_colloquial_respectful', register: 'approachable_dialect_aware', allow_solutions: true };
  }

  /**
   * 6. Dialect Adaptation Directives (passed to llama.cpp prompt AND used in offline synthesis)
   */
  buildDialectDirective(dialectAnalysis) {
    const info = dialectAnalysis.variety_info;
    if (dialectAnalysis.opaque_slang?.is_opaque) {
      return `تنبيه صدق: ورد مصطلح غامض أو غير معروف (${dialectAnalysis.opaque_slang.token}). ممنوع تخمين معناه؛ اعترف بعدم الفهم واطلب توضيحه.`;
    }
    const idiomNote =
      dialectAnalysis.idioms_detected.length > 0
        ? `تعبيرات مجازية مفهومة: ${dialectAnalysis.idioms_detected.map((i) => i.meaning_msa).join('؛ ')}.`
        : '';
    return `تجاوب مع المستخدم بلغة/لهجة (${info.name_ar} - ${dialectAnalysis.primary_code}) بسلاسة وطبيعية مع الحفاظ على دقة المعنى. ${idiomNote}`.trim();
  }

  /**
   * 7. Clarification Intelligence
   */
  planClarification({ intent, dialectAnalysis, contextSnapshot }) {
    if (dialectAnalysis.opaque_slang?.is_opaque) {
      return {
        needed: true,
        reason: 'opaque_or_unknown_expression',
        question: `لم أفهم المقصود بـ «${dialectAnalysis.opaque_slang.token}» بدقة، ولا أريد تخمين معناه؛ هل يمكنك توضيحه باختصار؟`,
        slots_asked: [],
      };
    }

    if (intent === DIALOGUE_INTENTS.SINGLE_QUESTION_REQUEST) {
      const missing = ['jurisdiction', 'legal_subject', 'amount'].filter((s) => !contextSnapshot.resolved_slots[s]);
      const targetSlot = missing[0] || 'goal';
      const labels = {
        jurisdiction: 'في أي دولة أو نظام قانوني يندرج موضوعك؟',
        legal_subject: 'ما نوع العقد أو الواقعة محل الاستفسار؟',
        amount: 'ما القيمة المالية أو المدة المحددة في الواقعة؟',
        goal: 'ما النتيجة المحددة التي ترغب في الوصول إليها الآن؟',
      };
      return {
        needed: true,
        single_question_only: true,
        reason: 'user_requested_single_question',
        question: labels[targetSlot],
        slots_asked: missing[0] ? [targetSlot] : [],
      };
    }

    return { needed: false, reason: null, question: null, slots_asked: [] };
  }

  /**
   * Pre-generation Cognitive Dialogue Orchestration (runs BEFORE llama.cpp or deterministic synthesis)
   */
  prepareTurn({ sessionId = 'default', userMessage, memoryHits = [] }) {
    // 6. Dialect + Typo + Idiom + Code-switching Analysis
    const dialectAnalysis = this.dialects.analyze(userMessage);

    // 2, 4, 9. Context Tracking, Turn Management & Topic Transitions
    const contextSnapshot = this.context.updateContext(sessionId, userMessage);

    // 1. Intent Understanding
    const intent = this.understandIntent(userMessage, contextSnapshot);

    // 5. Tone Adaptation
    const tone = this.selectTone(intent, dialectAnalysis);

    // 8. Listening Mode
    const listeningMode = intent === DIALOGUE_INTENTS.LISTENING_REQUEST || intent === DIALOGUE_INTENTS.VENTING;

    // 7. Clarification Intelligence
    const clarification = this.planClarification({ intent, dialectAnalysis, contextSnapshot });

    // 6. Dialect Adaptation Prompt Directive
    const dialectDirective = this.buildDialectDirective(dialectAnalysis);

    // 3. Conversational Memory Integration
    const conversationalMemorySummary = {
      resolved_slots: contextSnapshot.resolved_slots,
      corrections_applied: contextSnapshot.correction_info.applied_corrections,
      long_term_hits: memoryHits.map((m) => ({ key: m.key, value: m.value })),
    };

    const systemInstructions = [
      dialectDirective,
      `مقصد المستخدم: ${intent} · الأسلوب المطلوب: ${tone.style}.`,
      listeningMode
        ? 'وضع الإنصات الفعّال (Listening Mode): استمع بتعاطف وهدوء ولخّص شعور المستخدم باختصار دون تقديم حلول أو خطوات عملية أو نصائح غير مطلوبة.'
        : '',
      contextSnapshot.topic_transition.returned_to_prior
        ? `عاد المستخدم إلى الموضوع السابق (${contextSnapshot.topic_transition.to})؛ اربط الرد مباشرة بما سبق ذكره في ذلك الموضوع.`
        : '',
      contextSnapshot.correction_info.applied_corrections.length > 0
        ? `حدّث المستخدم معلومة سابقة: ${JSON.stringify(contextSnapshot.correction_info.applied_corrections)}. اعتمد القيمة الجديدة فقط.`
        : '',
      Object.keys(contextSnapshot.resolved_slots).length > 0
        ? `معطيات سبق أن أجاب عنها المستخدم (ممنوع تكرار سؤالها): ${JSON.stringify(contextSnapshot.resolved_slots)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      intent,
      tone,
      listening_mode: listeningMode,
      dialect_analysis: dialectAnalysis,
      context_snapshot: contextSnapshot,
      conversational_memory: conversationalMemorySummary,
      clarification,
      system_instructions: systemInstructions,
    };
  }

  /**
   * Composes natural, dialect-aware response when local llama-server is offline,
   * or validates & refines live llama.cpp output via Module 10 (Response Quality Control).
   */
  synthesizeOrValidateReply({ sessionId = 'default', preparedTurn, rawLlmReply = null, retrievalHits = [], deterministicMath = null }) {
    const { intent, dialect_analysis, context_snapshot, clarification, listening_mode } = preparedTurn;
    let draft = rawLlmReply;

    if (!draft) {
      const code = dialect_analysis.primary_code;

      // Opaque unknown term -> honest admission without guessing
      if (dialect_analysis.opaque_slang?.is_opaque) {
        draft = clarification.question;
      }
      // Listening Mode -> empathetic listening ONLY, zero unsolicited solutions
      else if (listening_mode) {
        if (code === 'ar-EG') {
          draft = 'أنا سامعك ومقدّر جدًا اللي بتمر بيه دلوقتي. خد راحتك واحكيلي زي ما تحب، ومش هعرض أي حلول غير لما تطلب ده بنفسك.';
        } else if (code === 'en') {
          draft = 'I hear you, and I am here to listen without offering unsolicited solutions. Feel free to share whatever is on your mind.';
        } else {
          draft = 'أنا منصت إليك تمامًا ومقدّر لما تمر به. يمكنك التحدث بحرية كما تشاء دون أن أقدم أي حلول أو نصائح إلا إذا طلبت ذلك.';
        }
      }
      // Single question requested
      else if (intent === DIALOGUE_INTENTS.SINGLE_QUESTION_REQUEST && clarification.needed) {
        draft = clarification.question;
      }
      // Memory recall inside dialogue
      else if (intent === DIALOGUE_INTENTS.MEMORY_RECALL) {
        const s = context_snapshot.resolved_slots;
        draft = `من سياق محادثتنا: الاسم المسجل هو (${s.user_name || 'غير مذكور'})، وآخر مبلغ معتمد هو (${s.amount || 'غير مذكور'})، والدولة (${s.jurisdiction || 'غير مذكورة'}).`;
      }
      // Correction acknowledged explicitly
      else if (intent === DIALOGUE_INTENTS.CORRECTION) {
        const corrText = context_snapshot.correction_info.applied_corrections
          .map((c) => `${c.slot}: تم التحديث من (${c.old_value}) إلى (${c.new_value})`)
          .join('، ');
        draft = corrText
          ? `تم تحديث المعلومة واعتمادها في سياق الحوار: ${corrText}.`
          : `تم تسجيل التعديل الذي أوضحته في السياق: ${JSON.stringify(context_snapshot.resolved_slots)}.`;
      }
      // Greeting tailored to dialect
      else if (intent === DIALOGUE_INTENTS.GREETING) {
        const greetings = {
          'ar-EG': 'أهلًا بيك! منور الدنيا، قولي إزاي أقدر أساعدك النهاردة سواء في موضوع قانوني أو هندسي أو أي استفسار؟',
          'ar-SA': 'يا هلا والله وحياك، أبشر بسعدك، وش الموضوع اللي حاب نناقشه اليوم؟',
          'ar-AE': 'يا هلا ومرحبًا بك، علومك؟ خبرني شو اللي في بالك وأنا حاضر.',
          'ar-KW': 'يا هلا فيك، شلونك؟ آمرني شنو الموضوع اللي حاب نتكلم فيه؟',
          'ar-LEV': 'أهلين وسهلين! كيفك اليوم؟ خبرني شو حابب تسأل أو تناقش؟',
          'ar-IQ': 'هلا والله عيني، شلونك؟ گولي شنو موضوعك اليوم واني حاضر.',
          'ar-SD': 'حبابك عشرة يا زول! أخبارك شنو؟ اتفضل قول لي داير شنو اليوم.',
          'ar-MA': 'أهلًا خويا، لاباس عليك؟ قول لي شنو بغيتي نعاونك فيه اليوم.',
          en: 'Hello! How can I help you today across legal, technical, or general topics?',
          fr: 'Bonjour ! Comment puis-je vous aider aujourd’hui ?',
        };
        draft = greetings[code] || `أهلًا بك (${dialect_analysis.variety_info.name_ar})! تفضل بطرح موضوعك وسأتابع معك السياق بدقة.`;
      }
      // Topic return acknowledgement + context recall
      else if (context_snapshot.topic_transition.returned_to_prior) {
        draft = `رجعنا مجددًا إلى موضوع (${context_snapshot.topic_transition.to}) مع الاحتفاظ بجميع المعطيات السابقة: ${JSON.stringify(context_snapshot.resolved_slots)}.`;
      }
      // Idiom comprehension
      else if (dialect_analysis.idioms_detected.length > 0 && retrievalHits.length === 0 && !deterministicMath?.detected) {
        const idiom = dialect_analysis.idioms_detected[0];
        draft = `فهمت قصدك من التعبير الدارج (${idiom.region}): المعنى المقصود هو أن ${idiom.meaning_msa}`;
      }
    }

    // 10. Response Quality Control
    const qc = this.runQualityControl({
      draft: draft || '',
      preparedTurn,
    });

    this.context.recordAssistantReply(sessionId, qc.checked_reply, clarification.slots_asked);

    return {
      reply: qc.checked_reply,
      quality_control: qc,
    };
  }

  /**
   * 10. Response Quality Control (STRICT: rejects empty/trivial replies)
   */
  runQualityControl({ draft, preparedTurn }) {
    const issues = [];
    let checked = String(draft || '').trim();

    if (!checked || checked.length < 2) {
      issues.push('EMPTY_OR_TRIVIAL_REPLY_REJECTED');
    }

    // Verify listening mode did not leak unsolicited imperative solutions
    if (preparedTurn.listening_mode && /أنصحك|يجب عليك أن|الحل هو|خطوات الحل|you should/i.test(checked)) {
      issues.push('LISTENING_MODE_SOLUTION_LEAK_STRIPPED');
      checked = 'أنا منصت إليك تمامًا ومقدّر لموقفك. خذ وقتك في الحديث كما تشاء، ولن أقدم أي حلول إلا إذا طلبت ذلك.';
    }

    // Verify no repeated question about already-resolved slots
    const resolved = preparedTurn.context_snapshot.resolved_slots || {};
    if (resolved.jurisdiction && /في أي دولة|ما هي الدولة/i.test(checked)) {
      issues.push('REPEATED_JURISDICTION_QUESTION_DETECTED');
    }
    if (resolved.amount && /كم المبلغ|ما هو المبلغ/i.test(checked)) {
      issues.push('REPEATED_AMOUNT_QUESTION_DETECTED');
    }

    return {
      passed: issues.length === 0 && checked.length >= 2,
      issues,
      checked_reply: checked,
    };
  }
}
