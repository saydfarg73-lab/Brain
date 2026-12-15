/**
 * ALHELBAWEY POLYMATH BRAIN — Unified 10-Layer Orchestrator
 * Integrates Language Core, Natural Dialogue Engine (10 conversational functions),
 * Dialect Intelligence (21 Arabic varieties + 12 global languages), Dialogue Context Manager,
 * Reasoning Engine, Long-Term Memory, Knowledge Retrieval, Learning Engine,
 * Multidisciplinary Intelligence, Safety & Truthfulness, Model Manager, and Inference Engine.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectLanguageAndDialect } from './language_core.mjs';
import { NaturalDialogueEngine, DIALOGUE_INTENTS } from './natural_dialogue_engine.mjs';
import { buildReasoningPlan, EPISTEMIC_LABELS } from './reasoning_engine.mjs';
import { DialogueIntelligence } from './dialogue_intelligence.mjs';
import { LongTermMemory } from './long_term_memory.mjs';
import { KnowledgeRetrieval } from './knowledge_retrieval.mjs';
import { LearningEngine } from './learning_engine.mjs';
import { routeDiscipline } from './multidisciplinary.mjs';
import { auditResponseTruthfulness } from './safety_truthfulness.mjs';
import { ModelManager } from './model_manager.mjs';
import { allocateContextBudget } from '../inference/context_budget.mjs';
import { EngineRegistry } from '../inference/engine_registry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class AlhelbaweyPolymathBrain {
  constructor(options = {}) {
    const rootDir = options.rootDir || path.resolve(__dirname, '..');
    this.dialogue = new DialogueIntelligence();
    this.naturalDialogue = new NaturalDialogueEngine();
    this.memory = new LongTermMemory(options.memoryPath || null);
    this.knowledge = new KnowledgeRetrieval();
    this.learning = new LearningEngine(options.feedbackPath || null);
    this.models = new ModelManager(path.join(rootDir, 'MODEL_MANIFEST.json'));
    this.engines = new EngineRegistry(options.engineConfig || {});
  }

  async processQuery({
    query,
    sessionId = 'default',
    history = [],
    useLiveEngine = true,
    engineId = 'llama.cpp-server',
  }) {
    const startMs = performance.now();

    // Layer 1: Language Core + Dialect Intelligence
    const langInfo = detectLanguageAndDialect(query);

    // Layer 3A: Legacy Dialogue Slot State (kept synced for backward compatibility)
    const dialogueState = this.dialogue.processTurn(sessionId, query, history);

    // Layer 4: Long-Term Memory Write/Recall Handling
    let memoryWriteResult = null;
    if (dialogueState.intent === 'memory_write') {
      memoryWriteResult = this.memory.upsert({
        key: `fact_${Date.now()}`,
        value: query.replace(/^(تذكر|احفظ|سجل في الذاكرة|remember|save fact)[:\s]*/i, '').trim(),
        category: 'user_fact',
        verified: true,
        source: `session:${sessionId}`,
      });
    } else if (dialogueState.resolved_slots.user_name) {
      this.memory.upsert({
        key: 'user_name',
        value: dialogueState.resolved_slots.user_name,
        category: 'user_profile',
        verified: true,
        source: `session:${sessionId}`,
      });
    }

    const memoryHits = this.memory.retrieve(query, 4);

    // Layer 3B: Natural Dialogue Engine (10 interconnected conversational functions)
    const preparedTurn = this.naturalDialogue.prepareTurn({
      sessionId,
      userMessage: query,
      memoryHits,
    });

    // Normalize colloquial typos before domain routing & RAG search
    const normalizedForRouting = preparedTurn.dialect_analysis.normalized_meaning_hint || query;

    // Layer 7: Multidisciplinary Routing (skip heavy domain directive in pure listening mode)
    const discipline = preparedTurn.listening_mode
      ? {
          id: 'listening_support',
          label: 'الإنصات التفاعلي (Listening Mode)',
          system_directive: 'استمع بتعاطف دون تقديم نصائح أو حلول غير مطلوبة.',
        }
      : routeDiscipline(`${query} ${normalizedForRouting}`, dialogueState.intent);

    // Layer 5: Verified Knowledge Retrieval (RAG)
    const retrievalHits =
      preparedTurn.listening_mode ||
      preparedTurn.intent === DIALOGUE_INTENTS.GREETING ||
      preparedTurn.intent === DIALOGUE_INTENTS.CORRECTION ||
      preparedTurn.intent === DIALOGUE_INTENTS.SINGLE_QUESTION_REQUEST ||
      preparedTurn.dialect_analysis.opaque_slang?.is_opaque
        ? []
        : this.knowledge.search(`${query} ${normalizedForRouting}`, {
            domain: discipline.id === 'general' ? null : discipline.id,
            limit: 3,
          });

    // Layer 2: Reasoning & Deterministic Math/Logic
    const reasoning = buildReasoningPlan({
      query,
      domain: discipline.id,
      dialogueState: {
        ...dialogueState,
        resolved_slots: {
          ...dialogueState.resolved_slots,
          ...preparedTurn.context_snapshot.resolved_slots,
        },
      },
      retrievalHits,
      memoryHits,
    });

    // Layer 10: Context Budget Calculation (8192 target)
    const systemPrompt = [
      'أنت ALHELBAWEY POLYMATH BRAIN لمنصة الهلباوي و ATYA LEGAL MIND.',
      discipline.system_directive,
      preparedTurn.system_instructions,
      'ميّز بوضوح بين المعلومة المؤكدة والاحتمال والاستنتاج والرأي. لا تختلق مراجع أو مواد قانونية أبدًا.',
    ]
      .filter(Boolean)
      .join('\n');

    const primaryRag = retrievalHits.filter((h) => h.record_type === 'PRIMARY_TEXT');
    const commentaryRag = retrievalHits.filter((h) => h.record_type === 'COMMENTARY');
    const ragText = [
      ...primaryRag.map((h) => `[مصدر أصلي (${h.version || 'v1'}): ${h.source}]\n${h.content}`),
      ...commentaryRag.map((h) => `[شرح/منهجية مساعدة (${h.version || 'v1'}): ${h.source}]\n${h.content}`),
    ].join('\n\n');
    const memoryText = memoryHits
      .map((m) => `[ذاكرة (${m.verified ? 'موثقة' : 'غير موثقة'}): ${m.key}] ${m.value}`)
      .join('\n');

    const budget = allocateContextBudget({
      maxContextTokens: 8192,
      systemPrompt,
      memoryText,
      ragText,
      historyTurns: preparedTurn.context_snapshot.recent_turns,
      userQuery: query,
    });

    // Attempt live inference via llama.cpp if available
    let engineExecution = {
      used_live_llm: false,
      engine_id: engineId,
      status: 'OFFLINE_DETERMINISTIC_SYNTHESIS',
      text: null,
    };

    if (useLiveEngine) {
      const liveRes = await this.engines.generate(engineId, {
        messages: [
          { role: 'system', content: `${systemPrompt}\n\n${memoryText}\n\n${ragText}`.trim() },
          ...preparedTurn.context_snapshot.recent_turns
            .slice(-8)
            .map((t) => ({ role: t.role, content: t.content })),
        ],
        max_tokens: budget.reserved_output_tokens,
        temperature: 0.2,
      });

      if (liveRes.ok) {
        engineExecution = {
          used_live_llm: true,
          engine_id: engineId,
          status: 'LIVE_LLAMA_CPP_COMPLETED',
          text: liveRes.text,
          model: liveRes.model,
        };
      } else {
        engineExecution.reason = liveRes.error;
      }
    }

    // Integrate Natural Dialogue Engine Synthesis & Quality Control
    let draftResponse = engineExecution.text;
    let dialogueQc = null;

    if (draftResponse) {
      const validated = this.naturalDialogue.synthesizeOrValidateReply({
        sessionId,
        preparedTurn,
        rawLlmReply: draftResponse,
        retrievalHits,
        deterministicMath: reasoning.deterministic_math,
      });
      draftResponse = validated.reply;
      dialogueQc = validated.quality_control;
    } else {
      const naturalDraft = this.naturalDialogue.synthesizeOrValidateReply({
        sessionId,
        preparedTurn,
        rawLlmReply: null,
        retrievalHits,
        deterministicMath: reasoning.deterministic_math,
      });
      dialogueQc = naturalDraft.quality_control;

      if (
        naturalDraft.reply &&
        (preparedTurn.listening_mode ||
          preparedTurn.dialect_analysis.opaque_slang?.is_opaque ||
          preparedTurn.intent === DIALOGUE_INTENTS.SINGLE_QUESTION_REQUEST ||
          preparedTurn.intent === DIALOGUE_INTENTS.CORRECTION ||
          preparedTurn.intent === DIALOGUE_INTENTS.MEMORY_RECALL ||
          preparedTurn.intent === DIALOGUE_INTENTS.GREETING ||
          preparedTurn.context_snapshot.topic_transition.returned_to_prior ||
          (preparedTurn.dialect_analysis.idioms_detected.length > 0 && retrievalHits.length === 0 && !reasoning.deterministic_math.detected))
      ) {
        draftResponse = naturalDraft.reply;
      } else {
        draftResponse = this.composeGroundedDeterministicReply({
          query,
          langInfo,
          dialogueState,
          preparedTurn,
          discipline,
          reasoning,
          retrievalHits,
          memoryHits,
          memoryWriteResult,
        });
      }
    }

    // Layer 8: Safety & Truthfulness Gate
    const safetyAudit = auditResponseTruthfulness({
      query,
      draftResponse,
      domain: discipline.id,
      retrievalHits,
      memoryHits,
      deterministicMath: reasoning.deterministic_math,
    });

    this.dialogue.recordAssistantTurn(
      sessionId,
      safetyAudit.final_response,
      dialogueState.non_redundant_clarifications
    );

    const latencyMs = Number((performance.now() - startMs).toFixed(2));

    return {
      reply: safetyAudit.final_response,
      epistemic_summary: {
        primary_status:
          reasoning.deterministic_math.detected || retrievalHits.length > 0 || memoryHits.length > 0
            ? EPISTEMIC_LABELS.CONFIRMED_FACT
            : safetyAudit.refusal_triggered || preparedTurn.dialect_analysis.opaque_slang?.is_opaque
            ? EPISTEMIC_LABELS.UNKNOWN
            : EPISTEMIC_LABELS.INFERENCE,
        citations: retrievalHits.map((h) => ({ id: h.id, title: h.title, source: h.source })),
      },
      layers: {
        language_core: langInfo,
        natural_dialogue_engine: {
          intent: preparedTurn.intent,
          tone: preparedTurn.tone,
          listening_mode: preparedTurn.listening_mode,
          dialect_analysis: preparedTurn.dialect_analysis,
          context_snapshot: {
            turn_index: preparedTurn.context_snapshot.turn_index,
            active_topic: preparedTurn.context_snapshot.active_topic,
            topic_stack: preparedTurn.context_snapshot.topic_stack,
            topic_transition: preparedTurn.context_snapshot.topic_transition,
            resolved_slots: preparedTurn.context_snapshot.resolved_slots,
            correction_info: preparedTurn.context_snapshot.correction_info,
          },
          clarification: preparedTurn.clarification,
          quality_control: dialogueQc,
        },
        dialogue_intelligence: {
          intent: dialogueState.intent,
          resolved_slots: {
            ...dialogueState.resolved_slots,
            ...preparedTurn.context_snapshot.resolved_slots,
          },
          non_redundant_clarifications: dialogueState.non_redundant_clarifications,
        },
        multidisciplinary: discipline,
        reasoning_engine: reasoning,
        long_term_memory: {
          write_event: memoryWriteResult,
          retrieved_count: memoryHits.length,
          hits: memoryHits,
        },
        knowledge_retrieval: {
          hits_count: retrievalHits.length,
          hits: retrievalHits,
        },
        safety_truthfulness: {
          passed_truth_gate: safetyAudit.passed_truth_gate,
          refusal_triggered: safetyAudit.refusal_triggered,
          warnings: safetyAudit.warnings,
        },
        model_manager: {
          active_model: this.models.activeModelId,
          canary_model: this.models.canaryModelId,
        },
        inference_engine: {
          ...engineExecution,
          context_budget: budget,
        },
      },
      metrics: {
        latency_ms: latencyMs,
      },
    };
  }

  composeGroundedDeterministicReply({
    langInfo,
    dialogueState,
    preparedTurn,
    discipline,
    reasoning,
    retrievalHits,
    memoryHits,
    memoryWriteResult,
  }) {
    const parts = [];
    const mergedSlots = {
      ...dialogueState.resolved_slots,
      ...preparedTurn.context_snapshot.resolved_slots,
    };

    if (memoryWriteResult) {
      parts.push(
        `تم حفظ المعلومة في الذاكرة طويلة الأمد (سجل: ${memoryWriteResult.record.id}) — [تنبيه: هذا حفظ في الذاكرة وليس تعديلًا على أوزان النموذج].`
      );
    }

    if (memoryHits.length > 0) {
      const memSummary = memoryHits.map((m) => `• ${m.key}: ${m.value}`).join('\n');
      parts.push(`[معلومة مؤكدة من الذاكرة طويلة الأمد]:\n${memSummary}`);
    } else if (dialogueState.intent === 'memory_recall' && mergedSlots.user_name) {
      parts.push(`[معلومة مؤكدة من سياق الحوار]: اسمك المسجل في هذه الجلسة هو ${mergedSlots.user_name}.`);
    }

    if (reasoning.deterministic_math.detected) {
      parts.push(
        `[نتيجة حسابية مؤكدة]: ${reasoning.deterministic_math.expression} = ${reasoning.deterministic_math.result}\nالخطوات:\n${reasoning.deterministic_math.steps.map((s) => `- ${s}`).join('\n')}`
      );
    }

    if (reasoning.domain_verifier?.verified && reasoning.domain_verifier.summary) {
      parts.push(`[نتيجة التحقق التخصصي الحتمي — ${discipline.label}]:\n${reasoning.domain_verifier.summary}`);
    }

    const primaryHits = retrievalHits.filter((h) => h.record_type === 'PRIMARY_TEXT');
    const commentaryHits = retrievalHits.filter((h) => h.record_type === 'COMMENTARY');

    if (primaryHits.length > 0) {
      const cited = primaryHits
        .map(
          (h) =>
            `• [نص أصلي | إصدار: ${h.version} | ${h.jurisdiction}] ${h.title}: ${h.content}\n  (المرجع: ${h.source} | SHA-256: ${h.content_sha256?.slice(0, 12)})`
        )
        .join('\n');
      parts.push(`[نصوص أصلية موثقة — مجال ${discipline.label}]:\n${cited}`);
    }

    if (commentaryHits.length > 0) {
      const notes = commentaryHits
        .map((h) => `• [شرح/منهجية مساعدة | إصدار: ${h.version}] ${h.title}: ${h.content}\n  (المصدر: ${h.source})`)
        .join('\n');
      parts.push(`[شروح ومنهجيات مساعدة (منفصلة عن النص الأصلي)]:\n${notes}`);
    }

    if (parts.length === 0) {
      const dialectName = preparedTurn.dialect_analysis.variety_info.name_ar || langInfo.support.label;
      parts.push(
        `تم تحليل رسالتك ضمن (${discipline.label}) وباللغة/اللهجة (${dialectName} · ${preparedTurn.dialect_analysis.primary_code}).\n` +
          `• الحالة المعرفية: لا تتوفر في قاعدة المعرفة المحلية وثيقة مطابقة نصيًا لهذا الاستعلام، كما أن خادم llama.cpp المحلي غير متصل حاليًا لإنتاج الصياغة اللغوية الحرة.\n` +
          `• معطيات السياق المحتفظ بها: ${Object.keys(mergedSlots).length ? JSON.stringify(mergedSlots) : 'لا توجد معطيات سابقة'}`
      );
    }

    if (dialogueState.non_redundant_clarifications.length > 0 && !preparedTurn.listening_mode) {
      const slotLabels = {
        jurisdiction: 'الدولة أو القانون الواجب التطبيق',
        legal_subject: 'نوع العقد أو النزاع القانوني',
      };
      const qs = dialogueState.non_redundant_clarifications.map((s) => slotLabels[s] || s).join('، ');
      parts.push(`لاستكمال التكييف القانوني بدقة (دون تكرار ما ذكرته سابقًا)، يُرجى تحديد: ${qs}.`);
    }

    return parts.join('\n\n');
  }
}
