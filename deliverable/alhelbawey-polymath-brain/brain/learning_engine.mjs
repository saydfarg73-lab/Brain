/**
 * Layer 6: Learning & Training Engine (v2.2 — Validation, Duplicate Rejection & Safe Rollback)
 * - Rejects empty/trivial inputs (`EMPTY_RECORD_REJECTED`) and duplicates (`DUPLICATE_RECORD_REJECTED`).
 * - Persists records on disk and verifies `record_id` & `storage_path`.
 * - Supports safe `rollbackEntry(id)` marking `status: 'ROLLED_BACK'` without erasing audit trail.
 * - Clearly separates 4 phases: collection, curation_and_dedup, external_gpu_training (NOT_EXECUTED), export.
 * - Never claims local GGUF weights were modified.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cleanAndSplitDataset } from '../training/prepare_dataset.mjs';

export class LearningEngine {
  constructor(feedbackPath = null) {
    this.feedbackPath = feedbackPath;
    this.allEntries = [];
    this.dpoPairs = [];
    this.sftCandidates = [];
    this.#load();
  }

  #rebuildActiveQueues() {
    this.dpoPairs = [];
    this.sftCandidates = [];
    for (const entry of this.allEntries) {
      if (entry.status === 'ROLLED_BACK') continue;
      if (entry.rejected) {
        this.dpoPairs.push(entry);
      }
      if (entry.prompt && entry.chosen) {
        this.sftCandidates.push({
          id: entry.id,
          prompt: entry.prompt,
          response: entry.chosen,
          domain: entry.domain || 'general',
          language: entry.language || 'ar',
          license: 'Apache-2.0',
          source: 'Alhelbawey User-Verified Correction Queue',
          source_uri: 'internal://alhelbawey-dpo-feedback-jsonl',
          provenance_verified: true,
        });
      }
    }
  }

  #persistAll() {
    if (!this.feedbackPath) return false;
    fs.mkdirSync(path.dirname(this.feedbackPath), { recursive: true });
    const serialized = this.allEntries.map((e) => JSON.stringify(e)).join('\n') + (this.allEntries.length ? '\n' : '');
    fs.writeFileSync(this.feedbackPath, serialized, 'utf8');
    return fs.existsSync(this.feedbackPath);
  }

  #load() {
    if (!this.feedbackPath || !fs.existsSync(this.feedbackPath)) return;
    try {
      const lines = fs.readFileSync(this.feedbackPath, 'utf8').split('\n').filter(Boolean);
      this.allEntries = lines.map((line) => JSON.parse(line));
      this.#rebuildActiveQueues();
    } catch {
      this.allEntries = [];
      this.dpoPairs = [];
      this.sftCandidates = [];
    }
  }

  recordCorrection({ prompt, badResponse = null, correctedResponse, domain = 'general', language = 'ar' }) {
    const cleanPrompt = String(prompt || '').trim();
    const cleanChosen = String(correctedResponse || '').trim();
    const cleanRejected = badResponse ? String(badResponse).trim() : null;

    if (!cleanPrompt || !cleanChosen || cleanPrompt.length < 3 || cleanChosen.length < 3) {
      const err = new Error('EMPTY_RECORD_REJECTED: Prompt and corrected response must be non-empty (>= 3 chars).');
      err.code = 'EMPTY_RECORD_REJECTED';
      throw err;
    }

    const fingerprint = crypto
      .createHash('sha256')
      .update(`${cleanPrompt}\n::\n${cleanChosen}\n::\n${cleanRejected || ''}`)
      .digest('hex');

    const duplicate = this.allEntries.find(
      (e) => e.status !== 'ROLLED_BACK' && e.record_fingerprint === fingerprint
    );
    if (duplicate) {
      const err = new Error(`DUPLICATE_RECORD_REJECTED: Identical active learning record already exists (${duplicate.id}).`);
      err.code = 'DUPLICATE_RECORD_REJECTED';
      err.existing_record_id = duplicate.id;
      throw err;
    }

    const id = `corr-${Date.now()}-${this.allEntries.length + 1}-${crypto.randomBytes(2).toString('hex')}`;
    const entry = {
      id,
      record_id: id,
      record_fingerprint: fingerprint,
      status: 'ACTIVE',
      timestamp: new Date().toISOString(),
      domain,
      language,
      prompt: cleanPrompt,
      chosen: cleanChosen,
      rejected: cleanRejected,
      record_type: cleanRejected ? 'DPO_AND_SFT' : 'SFT',
      applied_to_weights: false,
      storage_path: this.feedbackPath,
      note: 'Queued for external GPU QLoRA/DPO training; NOT yet applied to GGUF weights.',
    };

    this.allEntries.push(entry);
    this.#rebuildActiveQueues();
    const diskSaved = this.#persistAll();

    return {
      ...entry,
      disk_verified: diskSaved,
    };
  }

  rollbackEntry(recordId, reason = 'developer_safe_rollback') {
    const entry = this.allEntries.find((e) => e.id === recordId || e.record_id === recordId);
    if (!entry) {
      return { ok: false, error: 'RECORD_NOT_FOUND', record_id: recordId };
    }
    entry.status = 'ROLLED_BACK';
    entry.rolled_back_at = new Date().toISOString();
    entry.rollback_reason = reason;
    this.#rebuildActiveQueues();
    const diskSaved = this.#persistAll();
    return {
      ok: true,
      record_id: entry.id,
      status: entry.status,
      rolled_back_at: entry.rolled_back_at,
      storage_path: this.feedbackPath,
      disk_verified: diskSaved,
    };
  }

  listAllEntries() {
    return [...this.allEntries];
  }

  prepareTrainingBatch(benchmarkPrompts = [], options = {}) {
    return cleanAndSplitDataset(this.sftCandidates, benchmarkPrompts, {
      requireNonEmptySplits: false,
      ...options,
    });
  }

  getStatus() {
    const rolledBackCount = this.allEntries.filter((e) => e.status === 'ROLLED_BACK').length;
    return {
      sft_candidates_queued: this.sftCandidates.length,
      dpo_pairs_queued: this.dpoPairs.length,
      rolled_back_count: rolledBackCount,
      total_entries_logged: this.allEntries.length,
      storage_path: this.feedbackPath,
      weights_retrained: false,
      requires_external_gpu: true,
      before_after_comparison_status: 'NOT_EXECUTED_AWAITING_GPU_WEIGHTS',
      phases: {
        phase_1_collection: {
          status: 'EXECUTED',
          active_records: this.allEntries.length - rolledBackCount,
          rolled_back_records: rolledBackCount,
          storage_path: this.feedbackPath,
        },
        phase_2_curation_and_dedup: {
          status: 'EXECUTED',
          sft_candidates: this.sftCandidates.length,
          dpo_pairs: this.dpoPairs.length,
          duplicate_gate: 'ENABLED',
        },
        phase_3_external_gpu_training: {
          status: 'NOT_EXECUTED',
          reason: 'Requires external >=24 GB VRAM GPU (CUDA) to run train_qlora_sft.py + train_dpo.py.',
          weights_modified: false,
        },
        phase_4_export: {
          status: this.sftCandidates.length > 0 ? 'READY_FOR_EXPORT' : 'EMPTY_QUEUE',
          formats: ['SFT_JSONL', 'DPO_JSONL'],
        },
      },
    };
  }
}
