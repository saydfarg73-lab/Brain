/**
 * ALHELBAWEY POLYMATH BRAIN — Unified 10-Layer Orchestrator (v2.1 — Corrective Fix)
 * - Strictly separates temporary session slots from persistent Long-Term Memory.
 * - User dialogue assertions default to USER_ASSERTED_UNVERIFIED (never auto-marked verified).
 * - Executes Stages 1–4 of Reasoning Engine -> Generates/Composes Draft -> Runs Quality Control
 *   and Safety Gate -> Executes REAL Stage 5 Post-Generation Audit on the actual draft!
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectLanguageAndDialect } from './language_core.mjs';
import { NaturalDialogueEngine, DIALOGUE_INTENTS } from './natural_dialogue_engine.mjs';
import {
  buildReasoningPlan,
  finalizeReasoningWithAudit,
  EPISTEMIC_LABELS,
} from './reasoning_engine.mjs';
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
    maxTokens = 360,
  }) {
    const startMs = performance.now();

    // Layer 1: Language Core + Dialect Intelligence
    const langInfo = detectLanguageAndDialect(query);

    // Layer 3A: Legacy Dialogue Slot State
    const dialogueState = this.dialogue.processTurn(sessionId, query, history);

    // Layer 3B: Natural Dialogue Engine (10 interconnected modules)
    const memoryHitsPreview = this.memory.retrieve(query, 4);
    const preparedTurn = this.naturalDialogue.prepareTurn({
      sessionId,
      userMessage: query,
      memoryHits: memoryHitsPreview,
    });

    // Layer 4: Long-Term Memory Write (STRICTLY separated from temporary session slots)
    let memoryWriteResult = null;
    if (dialogueState.intent === 'memory_write' || preparedTurn.intent === DIALOGUE_INTENTS.MEMORY_WRITE) {
      memoryWriteResult = this.memory.upsert({
        key: `user_fact_${Date.now()}`,
        value: query
          .replace(/^(تذكر أن|تذكر|احفظ أن|احفظ|سجل عندك|سجل في الذاكرة|remember that|remember|save fact)[:\s]*/i, '')
          .trim(),
        category: 'user_assertion',
        verified: false,
        origin: 'user_dialogue',
        source: `session:${sessionId}`,
        sessionId,
      });
    }

    const memoryHits = memoryWriteResult ? this.memory.retrieve(query, 4) : memoryHitsPreview;

    // Normalized meaning hint (read-only routing hint, never mutates raw_text)
    const normalizedForRouting = preparedTurn.dialect_analysis.normalized_meaning_hint || query;

    // Layer 7: Multidisciplinary Routing
    const discipline = preparedTurn.listening_mode
      ? {
          id: 'listening_support',
          label: 'الإنصات التفاعلي (Listening Mode)',
          system_directive: 'استمع بتعاطف دون تقديم نصائح أو حلول غير مطلوبة.',
        }
      : routeDiscipline(`${query} ${normalizedForRouting}`, dialogueState.intent);

    // Layer 5: Verified Knowledge Retrieval (with independent SHA-256 & jurisdiction context)
    const sessionJurisdiction = preparedTurn.context_snapshot.resolved_slots?.jurisdiction || null;
    const retrievalHits =
      preparedTurn.listening_mode ||
      preparedTurn.intent === DIALOGUE_INTENTS.GREETING ||
      preparedTurn.intent === DIALOGUE_INTENTS.CORRECTION ||
      preparedTurn.intent === DIALOGUE_INTENTS.SINGLE_QUESTION_REQUEST ||
      preparedTurn.dialect_analysis.opaque_slang?.is_opaque
        ? []
        : this.knowledge.search(`${query} ${normalizedForRouting}`, {
            domain: discipline.id === 'general' ? null : discipline.id,
            jurisdiction: sessionJurisdiction,
            limit: 2,
          });

    // Layer 2 (Stages 1 -> 4): Real Executable Reasoning Pipeline
    const mergedSlots = {
      ...dialogueState.resolved_slots,
      ...preparedTurn.context_snapshot.resolved_slots,
    };

    const preAuditReasoning = buildReasoningPlan({
      query,
      domain: discipline.id,
      dialogueState: {
        ...dialogueState,
        resolved_slots: mergedSlots,
      },
      retrievalHits,
      memoryHits,
      langInfo,
      knowledgeBase: this.knowledge,
    });

    // Grounded facts & constructive legal hints passed to Qwen system context
    const groundedHints = [];
    if (preAuditReasoning.deterministic_math.detected) {
      if (preAuditReasoning.deterministic_math.verified) {
        groundedHints.push(
          `[نتيجة حسابية حتمية مؤكدة — التزم بهذا الرقم حرفيًا]: ${preAuditReasoning.deterministic_math.expression} = ${preAuditReasoning.deterministic_math.result}`
        );
      } else {
        groundedHints.push(`[تنبيه رياضي حتمي]: ${preAuditReasoning.deterministic_math.error}`);
      }
    }
    if (preAuditReasoning.domain_verifier?.verified && preAuditReasoning.domain_verifier.summary) {
      groundedHints.push(`[تحقق تخصصي حتمي — التزم به حرفيًا]: ${preAuditReasoning.domain_verifier.summary}`);
    } else if (preAuditReasoning.domain_verifier?.error) {
      groundedHints.push(`[تنبيه تحقق تخصصي]: ${preAuditReasoning.domain_verifier.detail || preAuditReasoning.domain_verifier.error}`);
    }
    if (preAuditReasoning.constructive_legal) {
      groundedHints.push(
        `[إرشاد قانوني بناء (ATYA LEGAL MIND) — التزم بفصل: الوقائع | النصوص والمراجع | التحليل | الافتراضات والبيانات الناقصة، ولا تختلق أرقام مواد غير موجودة]:\n${preAuditReasoning.constructive_legal.formatted_arabic}`
      );
    }

    // Layer 10: Context Budget Calculation (8192 target)
    const systemPrompt = [
      'أنت ALHELBAWEY POLYMATH BRAIN لمنصة الهلباوي و ATYA LEGAL MIND.',
      discipline.system_directive,
      preparedTurn.system_instructions,
      ...groundedHints,
      'ميّز بوضوح بين المعلومة المؤكدة والاحتمال والاستنتاج والرأي. لا تختلق مراجع أو أرقام مواد قانونية أبدًا.',
    ]
      .filter(Boolean)
      .join('\n');

    const primaryRag = retrievalHits.filter((h) => h.record_type === 'PRIMARY_TEXT');
    const commentaryRag = retrievalHits.filter((h) => h.record_type === 'COMMENTARY');
    const ragText = [
      ...primaryRag.map((h) => `[مصدر أصلي (${h.version || 'v1'} | ${h.jurisdiction}): ${h.source}]\n${h.content}`),
      ...commentaryRag.map((h) => `[شرح/منهجية مساعدة منفصلة (${h.version || 'v1'}): ${h.source}]\n${h.content}`),
    ].join('\n\n');
    const memoryText = memoryHits
      .map((m) => `[ذاكرة (${m.verified ? 'موثقة' : 'قول مستخدم غير مؤكد'}): ${m.key}] ${m.value}`)
      .join('\n');

    const budget = allocateContextBudget({
      maxContextTokens: 8192,
      systemPrompt,
      memoryText,
      ragText,
      historyTurns: preparedTurn.context_snapshot.recent_turns,
      userQuery: query,
    });

    const preLlmDeterministicMs = Number((performance.now() - startMs).toFixed(2));
    const runtimeHealth = await this.engines.health(engineId);

    let engineExecution = {
      used_live_llm: false,
      engine_id: engineId,
      generation_mode: 'OFFLINE_DETERMINISTIC_FALLBACK',
      status: 'OFFLINE_DETERMINISTIC_FALLBACK',
      connection_status: runtimeHealth.connection_status || (runtimeHealth.reachable ? 'CONNECTED' : 'DISCONNECTED'),
      engine_path: runtimeHealth.engine_path || 'http://127.0.0.1:8089',
      server_url: runtimeHealth.server_url || 'http://127.0.0.1:8089',
      model_name: runtimeHealth.model_name || null,
      request_id: null,
      ttft_ms: null,
      tokens_per_second: null,
      generation_duration_ms: 0,
      prompt_tokens: null,
      completion_tokens: null,
      text: null,
      reason: useLiveEngine ? null : 'LIVE_ENGINE_DISABLED_FOR_CALL',
    };

    if (useLiveEngine) {
      const liveRes = await this.engines.generate(engineId, {
        messages: [
          { role: 'system', content: `${systemPrompt}\n\n${memoryText}\n\n${ragText}`.trim() },
          ...preparedTurn.context_snapshot.recent_turns
            .slice(-6)
            .map((t) => ({ role: t.role, content: t.content })),
        ],
        max_tokens: Math.min(budget.reserved_output_tokens, maxTokens),
        temperature: 0.25,
      });

      if (liveRes.ok && liveRes.text) {
        engineExecution = {
          used_live_llm: true,
          engine_id: engineId,
          generation_mode: 'LIVE_LLM_GENERATION',
          status: 'LIVE_LLM_GENERATION',
          connection_status: liveRes.connection_status || 'CONNECTED',
          engine_path: liveRes.engine_path || runtimeHealth.engine_path,
          server_url: liveRes.server_url || runtimeHealth.server_url,
          model_name: liveRes.model_name || liveRes.model || runtimeHealth.model_name || 'Qwen3-1.7B-Q4_K_M.gguf',
          model: liveRes.model_name || liveRes.model,
          request_id: liveRes.request_id,
          ttft_ms: liveRes.ttft_ms,
          tokens_per_second: liveRes.tokens_per_second,
          generation_duration_ms: liveRes.generation_duration_ms,
          prompt_tokens: liveRes.prompt_tokens,
          completion_tokens: liveRes.completion_tokens,
          usage: liveRes.usage || null,
          text: liveRes.text,
        };
      } else {
        engineExecution = {
          ...engineExecution,
          used_live_llm: false,
          generation_mode: 'OFFLINE_DETERMINISTIC_FALLBACK',
          status: 'OFFLINE_DETERMINISTIC_FALLBACK',
          connection_status: liveRes.connection_status || 'DISCONNECTED',
          request_id: liveRes.request_id || null,
          reason: liveRes.error || 'llama-server did not return a valid completion',
        };
      }
    }

    const postLlmStartMs = performance.now();

    // Compose or collect actual candidate draft BEFORE Quality Control & Stage 5 Audit
    let candidateDraft = engineExecution.used_live_llm ? engineExecution.text : null;
    let dialogueQc = null;

    if (candidateDraft) {
      const validated = this.naturalDialogue.synthesizeOrValidateReply({
        sessionId,
        preparedTurn,
        rawLlmReply: candidateDraft,
        retrievalHits,
        deterministicMath: preAuditReasoning.deterministic_math,
      });
      candidateDraft = validated.reply;
      dialogueQc = validated.quality_control;
    } else {
      const naturalDraft = this.naturalDialogue.synthesizeOrValidateReply({
        sessionId,
        preparedTurn,
        rawLlmReply: null,
        retrievalHits,
        deterministicMath: preAuditReasoning.deterministic_math,
      });

      const shouldUseNaturalDraft =
        naturalDraft.reply &&
        naturalDraft.quality_control?.passed &&
        (preparedTurn.listening_mode ||
          preparedTurn.dialect_analysis.opaque_slang?.is_opaque ||
          preparedTurn.intent === DIALOGUE_INTENTS.SINGLE_QUESTION_REQUEST ||
          preparedTurn.intent === DIALOGUE_INTENTS.CORRECTION ||
          preparedTurn.intent === DIALOGUE_INTENTS.MEMORY_RECALL ||
          preparedTurn.intent === DIALOGUE_INTENTS.GREETING ||
          preparedTurn.context_snapshot.topic_transition.returned_to_prior ||
          (preparedTurn.dialect_analysis.idioms_detected.length > 0 &&
            retrievalHits.length === 0 &&
            !preAuditReasoning.deterministic_math.detected));

      if (shouldUseNaturalDraft) {
        candidateDraft = naturalDraft.reply;
        dialogueQc = naturalDraft.quality_control;
      } else {
        candidateDraft = this.composeGroundedDeterministicReply({
          query,
          langInfo,
          dialogueState,
          preparedTurn,
          discipline,
          reasoning: preAuditReasoning,
          retrievalHits,
          memoryHits,
          memoryWriteResult,
        });
        dialogueQc = this.naturalDialogue.runQualityControl({
          draft: candidateDraft,
          preparedTurn,
        });
        this.naturalDialogue.context.recordAssistantReply(
          sessionId,
          dialogueQc.checked_reply,
          preparedTurn.clarification?.slots_asked || []
        );
        candidateDraft = dialogueQc.checked_reply;
      }
    }

    // Layer 8: Safety & Truthfulness Gate
    const safetyAudit = auditResponseTruthfulness({
      query,
      draftResponse: candidateDraft,
      domain: discipline.id,
      retrievalHits,
      memoryHits,
      deterministicMath: preAuditReasoning.deterministic_math,
      domainVerifier: preAuditReasoning.domain_verifier,
    });

    // Layer 2 (Stage 5 REAL EXECUTION): Deep Post-Generation Audit on the ACTUAL draft
    const reasoning = finalizeReasoningWithAudit(preAuditReasoning, {
      draftResponse: candidateDraft,
      query,
      domain: discipline.id,
      retrievalHits,
      safetyAudit,
    });

    this.dialogue.recordAssistantTurn(
      sessionId,
      safetyAudit.final_response,
      dialogueState.non_redundant_clarifications
    );

    const postLlmDeterministicMs = Number((performance.now() - postLlmStartMs).toFixed(2));
    const deterministicPipelineMs = Number((preLlmDeterministicMs + postLlmDeterministicMs).toFixed(2));
    const llmGenerationMs = engineExecution.used_live_llm ? Number(engineExecution.generation_duration_ms || 0) : 0;
    const latencyMs = Number((performance.now() - startMs).toFixed(2));
    const hasVerifiedPrimaryCitation = primaryRag.some((h) => h.integrity_verified === true && h.jurisdiction_match !== false);

    return {
      reply: safetyAudit.final_response,
      epistemic_summary: {
        primary_status:
          (reasoning.deterministic_math.detected && reasoning.deterministic_math.verified) ||
          reasoning.domain_verifier?.verified ||
          hasVerifiedPrimaryCitation ||
          memoryHits.some((m) => m.verified)
            ? EPISTEMIC_LABELS.CONFIRMED_FACT
            : safetyAudit.refusal_triggered || preparedTurn.dialect_analysis.opaque_slang?.is_opaque
            ? EPISTEMIC_LABELS.UNKNOWN
            : EPISTEMIC_LABELS.INFERENCE,
        citations: retrievalHits
          .filter((h) => h.integrity_verified === true)
          .map((h) => ({
            id: h.id,
            title: h.title,
            source: h.source,
            record_type: h.record_type,
            jurisdiction: h.jurisdiction,
            jurisdiction_match: h.jurisdiction_match,
            version: h.version,
            effective_date: h.effective_date,
          })),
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
          resolved_slots: mergedSlots,
          non_redundant_clarifications: dialogueState.non_redundant_clarifications,
        },
        multidisciplinary: discipline,
        reasoning_engine: reasoning,
        long_term_memory: {
          write_event: memoryWriteResult,
          retrieved_count: memoryHits.length,
          hits: memoryHits,
          conflicts: this.memory.getConflictLog(),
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
        deterministic_pipeline_ms: deterministicPipelineMs,
        llm_generation_ms: llmGenerationMs,
        generation_mode: engineExecution.generation_mode,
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
        `تم حفظ الإفادة في الذاكرة طويلة الأمد (سجل: ${memoryWriteResult.record.id} | الحالة: ${memoryWriteResult.record.verification_status} | ثقة: ${memoryWriteResult.record.confidence}) — [تنبيه: إفادة مستخدم غير موثقة تلقائيًا وليست تعديلًا على الأوزان].`
      );
    }

    if (memoryHits.length > 0) {
      const memSummary = memoryHits
        .map((m) => `• ${m.key}: ${m.value} [${m.verified ? 'موثقة' : 'إفادة مستخدم غير مؤكدة'} | ثقة: ${m.confidence ?? 0.5}]`)
        .join('\n');
      parts.push(`[معلومات مسترجعة من الذاكرة طويلة الأمد]:\n${memSummary}`);
    } else if (dialogueState.intent === 'memory_recall' && (mergedSlots.user_name || mergedSlots.amount)) {
      parts.push(
        `[معلومات الجلسة الحوارية المؤقتة]: الاسم (${mergedSlots.user_name || 'غير مذكور'})، وآخر مبلغ (${mergedSlots.amount || 'غير مذكور'})، والدولة (${mergedSlots.jurisdiction || 'غير محددة'}).`
      );
    }

    if (reasoning.deterministic_math.detected) {
      if (reasoning.deterministic_math.verified === false) {
        parts.push(
          `[تحقق رياضي — حالة حدية / غير معرّفة]: ${reasoning.deterministic_math.expression}\n• السبب: ${reasoning.deterministic_math.error}\n${(reasoning.deterministic_math.steps || []).map((s) => `- ${s}`).join('\n')}`
        );
      } else {
        parts.push(
          `[نتيجة حسابية مؤكدة]: ${reasoning.deterministic_math.expression} = ${reasoning.deterministic_math.result}\nالخطوات:\n${reasoning.deterministic_math.steps.map((s) => `- ${s}`).join('\n')}`
        );
      }
    }

    if (reasoning.domain_verifier) {
      if (reasoning.domain_verifier.verified && reasoning.domain_verifier.summary) {
        parts.push(`[نتيجة التحقق التخصصي الحتمي — ${discipline.label}]:\n${reasoning.domain_verifier.summary}`);
      } else if (reasoning.domain_verifier.error) {
        parts.push(`[تنبيه التحقق التخصصي — ${discipline.label}]: ${reasoning.domain_verifier.detail || reasoning.domain_verifier.error}`);
      } else if (discipline.id === 'medicine') {
        parts.push(`[فرز طبي أولي غير تشخيصي — ${reasoning.domain_verifier.triage_level}]: ${reasoning.domain_verifier.epistemic_boundary}`);
      } else if (reasoning.constructive_legal) {
        parts.push(reasoning.constructive_legal.formatted_arabic);
      } else if (discipline.id === 'law' && reasoning.domain_verifier.unverified_gaps?.length > 0) {
        parts.push(
          `[ما لم يتم التحقق منه قانونيًا]:\n${reasoning.domain_verifier.unverified_gaps.map((g) => `• ${g}`).join('\n')}`
        );
      }
    }

    const primaryHits = retrievalHits.filter((h) => h.record_type === 'PRIMARY_TEXT');
    const commentaryHits = retrievalHits.filter((h) => h.record_type === 'COMMENTARY');

    if (primaryHits.length > 0) {
      const cited = primaryHits
        .map(
          (h) =>
            `• [نص أصلي | إصدار: ${h.version} | نافذ: ${h.effective_date || 'N/A'} | الاختصاص: ${h.jurisdiction}${
              h.jurisdiction_match === false ? ' (تنبيه: لا يطابق اختصاص السياق)' : ''
            }] ${h.title}: ${h.content}\n  (المرجع: ${h.source} | SHA-256 متحقق: ${h.content_sha256?.slice(0, 12)})`
        )
        .join('\n');
      parts.push(`[نصوص أصلية موثقة — مجال ${discipline.label}]:\n${cited}`);
    }

    if (commentaryHits.length > 0) {
      const notes = commentaryHits
        .map((h) => `• [شرح فقهي/منهجي منفصل عن النص الأصلي | إصدار: ${h.version}] ${h.title}: ${h.content}\n  (المصدر: ${h.source})`)
        .join('\n');
      parts.push(`[شروح ومنهجيات مساعدة (منفصلة عن النص التشريعي)]:\n${notes}`);
    }

    if (parts.length === 0) {
      const dialectName = preparedTurn.dialect_analysis.variety_info.name_ar || langInfo.support.label;
      parts.push(
        `[وضع الاحتياط الحتمي — OFFLINE_DETERMINISTIC_FALLBACK]\n` +
          `تم تحليل رسالتك ضمن (${discipline.label}) وباللغة/اللهجة (${dialectName} · ${preparedTurn.dialect_analysis.primary_code}).\n` +
          `• السبب: خادم الاستدلال المحلي (llama-server) غير متاح حاليًا لإنتاج الصياغة اللغوية الحرة.\n` +
          `• معطيات السياق المحتفظ بها: ${Object.keys(mergedSlots).length ? JSON.stringify(mergedSlots) : 'لا توجد معطيات سابقة'}`
      );
    }

    if (dialogueState.non_redundant_clarifications.length > 0 && !preparedTurn.listening_mode && !reasoning.constructive_legal) {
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
