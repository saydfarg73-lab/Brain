/**
 * Chat Development Studio (brain/chat_development_studio.mjs)
 * Complete multi-session conversational workspace for developing, auditing,
 * correcting (DPO pairs), grounding memory, and preparing training batches
 * directly on top of AlhelbaweyPolymathBrain without modifying base GGUF weights.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cleanAndSplitDataset } from '../training/prepare_dataset.mjs';

export class ChatDevelopmentStudio {
  constructor({ brain, storageDir }) {
    if (!brain) throw new Error('ChatDevelopmentStudio requires an AlhelbaweyPolymathBrain instance.');
    this.brain = brain;
    this.storageDir = storageDir;
    this.sessionsPath = storageDir ? path.join(storageDir, 'chat_sessions.json') : null;
    this.sessions = new Map();
    this.#load();
  }

  #load() {
    if (!this.sessionsPath || !fs.existsSync(this.sessionsPath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.sessionsPath, 'utf8'));
      if (Array.isArray(raw?.sessions)) {
        for (const s of raw.sessions) {
          this.sessions.set(s.id, s);
        }
      }
    } catch {
      // Corrupt state ignored safely; keeps clean empty map
    }
  }

  #persist() {
    if (!this.sessionsPath) return;
    fs.mkdirSync(path.dirname(this.sessionsPath), { recursive: true });
    const payload = {
      updated_at: new Date().toISOString(),
      sessions: Array.from(this.sessions.values()),
    };
    fs.writeFileSync(this.sessionsPath, JSON.stringify(payload, null, 2));
  }

  createSession({ title = 'جلسة تطوير جديدة', focusDomain = 'general', targetDialect = 'auto' } = {}) {
    const id = `chat-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date().toISOString();
    const session = {
      id,
      title: String(title || 'جلسة تطوير جديدة').trim().slice(0, 100),
      focus_domain: focusDomain,
      target_dialect: targetDialect,
      created_at: now,
      updated_at: now,
      turns: [],
    };
    this.sessions.set(id, session);
    this.#persist();
    return session;
  }

  ensureSession(sessionId) {
    if (sessionId && this.sessions.has(sessionId)) {
      return this.sessions.get(sessionId);
    }
    return this.createSession({ title: 'جلسة تطوير العقل #1' });
  }

  listSessions() {
    return Array.from(this.sessions.values())
      .map((s) => ({
        id: s.id,
        title: s.title,
        focus_domain: s.focus_domain,
        target_dialect: s.target_dialect,
        created_at: s.created_at,
        updated_at: s.updated_at,
        turns_count: s.turns.length,
        approved_count: s.turns.filter((t) => t.feedback?.status === 'approved').length,
        corrected_count: s.turns.filter((t) => t.feedback?.status === 'corrected').length,
        last_preview: s.turns.length > 0 ? s.turns[s.turns.length - 1].user_message.slice(0, 80) : '',
      }))
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  }

  getSession(sessionId) {
    return this.sessions.get(sessionId) || null;
  }

  deleteSession(sessionId) {
    const existed = this.sessions.delete(sessionId);
    if (existed) this.#persist();
    return existed;
  }

  async sendMessage({ sessionId, message, llamaServerUrl = '', useLiveEngine = true }) {
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) {
      throw new Error('الرسالة فارغة ولا يمكن معالجتها.');
    }

    const session = this.ensureSession(sessionId);

    if (llamaServerUrl && typeof llamaServerUrl === 'string' && llamaServerUrl.trim()) {
      const { LlamaCppAdapter } = await import('../inference/llama_cpp_adapter.mjs');
      const custom = new LlamaCppAdapter({ serverUrl: llamaServerUrl.trim() });
      this.brain.engines.register('llama.cpp-server', {
        type: 'local',
        offline_capable: true,
        generate: (r) => custom.generateViaServer(r),
        health: () => custom.healthCheck(),
        inspect: () => custom.inspectRuntime(),
      });
    }

    const history = session.turns.flatMap((t) => [
      { role: 'user', content: t.user_message },
      { role: 'assistant', content: t.assistant_reply },
    ]);

    const result = await this.brain.processQuery({
      query: cleanMsg,
      sessionId: session.id,
      history,
      useLiveEngine,
    });

    const inf = result.layers?.inference_engine || {};
    const turnId = `turn-${session.turns.length + 1}-${crypto.randomBytes(2).toString('hex')}`;
    const turn = {
      id: turnId,
      turn_index: session.turns.length + 1,
      timestamp: new Date().toISOString(),
      user_message: cleanMsg,
      assistant_reply: result.reply,
      detected_dialect:
        result.layers?.natural_dialogue_engine?.dialect_analysis?.primary_code ||
        result.layers?.language_core?.language ||
        'unknown',
      variety_name_ar: result.layers?.natural_dialogue_engine?.dialect_analysis?.variety_info?.name_ar || 'غير محدد',
      intent: result.layers?.natural_dialogue_engine?.intent || result.layers?.dialogue_intelligence?.intent || 'unknown',
      domain: result.layers?.multidisciplinary?.id || 'general',
      domain_label: result.layers?.multidisciplinary?.label || 'عام',
      epistemic_status: result.epistemic_summary?.primary_status || 'INFERENCE',
      used_live_llm: Boolean(inf.used_live_llm),
      generation_mode: inf.generation_mode || (inf.used_live_llm ? 'LIVE_LLM_GENERATION' : 'OFFLINE_DETERMINISTIC_FALLBACK'),
      model_name: inf.model_name || null,
      request_id: inf.request_id || null,
      ttft_ms: inf.ttft_ms ?? null,
      tokens_per_second: inf.tokens_per_second ?? null,
      llm_generation_ms: result.metrics?.llm_generation_ms ?? inf.generation_duration_ms ?? 0,
      deterministic_pipeline_ms: result.metrics?.deterministic_pipeline_ms ?? result.metrics?.latency_ms ?? 0,
      latency_ms: result.metrics?.latency_ms || 0,
      feedback: null,
      brain_trace: result,
    };

    session.turns.push(turn);
    if (session.turns.length === 1 && (session.title.startsWith('جلسة تطوير') || session.title === 'جلسة جديدة')) {
      session.title = cleanMsg.slice(0, 48) + (cleanMsg.length > 48 ? '...' : '');
    }
    session.updated_at = turn.timestamp;
    this.#persist();

    return { session, turn };
  }

  submitTurnFeedback({ sessionId, turnId, action, correctedReply = '', note = '', domainOverride = null }) {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error('الجلسة غير موجودة.');

    const turn = session.turns.find((t) => t.id === turnId);
    if (!turn) throw new Error('الدور الحواري غير موجود.');

    const now = new Date().toISOString();
    const targetDomain = domainOverride || turn.domain || 'general';
    const lang = turn.detected_dialect || 'ar';

    if (action === 'approve') {
      const learningEntry = this.brain.learning.recordCorrection({
        prompt: turn.user_message,
        badResponse: null,
        correctedResponse: turn.assistant_reply,
        domain: targetDomain,
        language: lang,
      });

      turn.feedback = {
        status: 'approved',
        recorded_at: now,
        learning_id: learningEntry.id,
        record_id: learningEntry.record_id,
        storage_path: learningEntry.storage_path,
        disk_verified: learningEntry.disk_verified,
        applied_to_weights: false,
        note: note || 'تم اعتماد الإجابة كعينة SFT موثقة للتدريب القادم.',
      };
    } else if (action === 'correct') {
      const cleanCorrected = String(correctedReply || '').trim();
      if (!cleanCorrected) {
        throw new Error('EMPTY_RECORD_REJECTED: يجب كتابة الإجابة المصححة لبناء زوج DPO.');
      }

      const learningEntry = this.brain.learning.recordCorrection({
        prompt: turn.user_message,
        badResponse: turn.assistant_reply,
        correctedResponse: cleanCorrected,
        domain: targetDomain,
        language: lang,
      });

      turn.feedback = {
        status: 'corrected',
        recorded_at: now,
        learning_id: learningEntry.id,
        record_id: learningEntry.record_id,
        storage_path: learningEntry.storage_path,
        disk_verified: learningEntry.disk_verified,
        corrected_reply: cleanCorrected,
        rejected_reply: turn.assistant_reply,
        applied_to_weights: false,
        note: note || 'تم بناء زوج DPO (مرفوض مقابل مصحح) في قائمة الانتظار.',
      };
    } else if (action === 'rollback') {
      const recId = turn.feedback?.learning_id || turn.feedback?.record_id;
      if (!recId) {
        throw new Error('لا يوجد سجل تعلم مرتبط بهذا الدور لتنفيذ التراجع.');
      }
      const rb = this.rollbackLearningRecord(recId, note || 'developer_turn_rollback');
      turn.feedback = {
        ...turn.feedback,
        status: 'rolled_back',
        rolled_back_at: rb.rolled_back_at,
        note: note || 'تم التراجع الآمن عن السجل (ROLLED_BACK) مع حفظ أثر التدقيق.',
      };
    } else {
      throw new Error('نوع التقييم غير معروف؛ استخدم approve أو correct أو rollback.');
    }

    session.updated_at = now;
    this.#persist();

    return {
      turn,
      learning_status: this.brain.learning.getStatus(),
    };
  }

  rollbackLearningRecord(recordId, reason = 'developer_studio_rollback') {
    const rb = this.brain.learning.rollbackEntry(recordId, reason);
    if (!rb.ok) {
      throw new Error(`Rollback failed: ${rb.error}`);
    }
    let sessionModified = false;
    for (const s of this.sessions.values()) {
      for (const t of s.turns) {
        if (t.feedback && (t.feedback.learning_id === recordId || t.feedback.record_id === recordId)) {
          t.feedback.status = 'rolled_back';
          t.feedback.rolled_back_at = rb.rolled_back_at;
          sessionModified = true;
        }
      }
    }
    if (sessionModified) this.#persist();
    return {
      ...rb,
      learning_status: this.brain.learning.getStatus(),
    };
  }

  exportCuratedDataset({ benchmarkPrompts = [], seed = 42 } = {}) {
    const sftItems = this.brain.learning.sftCandidates;
    const dpoItems = this.brain.learning.dpoPairs;
    const allEntries = this.brain.learning.listAllEntries();
    const curatedSplit = cleanAndSplitDataset(sftItems, benchmarkPrompts, {
      seed,
      requireNonEmptySplits: false,
    });

    return {
      generated_at: new Date().toISOString(),
      weights_retrained: false,
      requires_external_gpu: true,
      storage_path: this.brain.learning.feedbackPath,
      sft_candidates_count: sftItems.length,
      dpo_pairs_count: dpoItems.length,
      rolled_back_count: allEntries.filter((e) => e.status === 'ROLLED_BACK').length,
      all_entries: allEntries,
      dpo_pairs: dpoItems,
      sft_candidates: sftItems,
      split_preview: curatedSplit.stats,
      learning_status: this.brain.learning.getStatus(),
      sft_jsonl: sftItems
        .map((x) =>
          JSON.stringify({
            id: x.id,
            instruction: x.prompt,
            output: x.response,
            domain: x.domain,
            language: x.language,
            license: x.license,
            source_uri: x.source_uri,
          })
        )
        .join('\n'),
      dpo_jsonl: dpoItems
        .map((x) =>
          JSON.stringify({
            id: x.id,
            prompt: x.prompt,
            chosen: x.chosen,
            rejected: x.rejected,
            domain: x.domain,
            language: x.language,
          })
        )
        .join('\n'),
    };
  }

  getSummary() {
    const sessions = this.listSessions();
    const totalTurns = sessions.reduce((acc, s) => acc + s.turns_count, 0);
    return {
      sessions_count: sessions.length,
      total_turns: totalTurns,
      memory_active_count: this.brain.memory.listActive().length,
      memory_unverified_count: this.brain.memory.listActive().filter((m) => !m.verified).length,
      memory_conflicts_count: this.brain.memory.getConflictLog().length,
      learning_status: this.brain.learning.getStatus(),
    };
  }
}
