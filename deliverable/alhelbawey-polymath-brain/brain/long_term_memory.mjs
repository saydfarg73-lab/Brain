/**
 * Layer 4: Long-Term Memory (v2.2 — Verified Persistent Storage & Conflict Audit)
 * - Strictly separates temporary session context (`is_session_memory: false`) from Long-Term Memory.
 * - Tracks `confidence` (0..1), `conflict_status`, provenance (`origin`, `verified_by`), and disk write verification.
 * - Supports explicit `verify()` and `editRecord()` with full conflict history audit.
 * - Explicitly separated from model weight training (`is_weight_training: false`).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeArabicForSearch } from './language_core.mjs';

export const MEMORY_VERIFICATION_STATUS = {
  VERIFIED: 'VERIFIED',
  USER_ASSERTED_UNVERIFIED: 'USER_ASSERTED_UNVERIFIED',
  CONFLICT_SUPERSEDED: 'CONFLICT_SUPERSEDED',
};

export const CONFLICT_STATUS = {
  NONE: 'NONE',
  CONFLICT_DETECTED_SUPERSEDED: 'CONFLICT_DETECTED_SUPERSEDED',
  RESOLVED_BY_EDIT: 'RESOLVED_BY_EDIT',
};

export class LongTermMemory {
  constructor(storagePath = null) {
    this.storagePath = storagePath;
    this.records = [];
    this.conflictLog = [];
    this.lastDiskVerification = { verified_on_disk: false, storage_path: storagePath, bytes: 0 };
    if (this.storagePath) {
      this.load();
    }
  }

  load() {
    if (!this.storagePath || !fs.existsSync(this.storagePath)) return;
    const lines = fs.readFileSync(this.storagePath, 'utf8').split('\n').filter(Boolean);
    this.records = lines.map((line) => JSON.parse(line));
    // Rehydrate conflicts from superseded records
    this.conflictLog = [];
    for (const r of this.records) {
      if (r.conflict_from_record_id) {
        const prev = this.records.find((p) => p.id === r.conflict_from_record_id);
        if (prev) {
          this.conflictLog.push({
            conflict_id: `conf-rehydrated-${r.id.slice(0, 8)}`,
            key: r.key,
            previous_record_id: prev.id,
            previous_value: prev.value,
            previous_source: prev.source,
            new_value: r.value,
            new_source: r.source,
            detected_at: r.created_at,
            resolution: r.conflict_status || CONFLICT_STATUS.CONFLICT_DETECTED_SUPERSEDED,
          });
        }
      }
    }
    const stat = fs.statSync(this.storagePath);
    this.lastDiskVerification = { verified_on_disk: true, storage_path: this.storagePath, bytes: stat.size };
  }

  persist() {
    if (!this.storagePath) {
      this.lastDiskVerification = { verified_on_disk: false, storage_path: null, bytes: 0 };
      return this.lastDiskVerification;
    }
    fs.mkdirSync(path.dirname(this.storagePath), { recursive: true });
    const serialized = this.records.map((r) => JSON.stringify(r)).join('\n') + (this.records.length ? '\n' : '');
    fs.writeFileSync(this.storagePath, serialized, 'utf8');
    const exists = fs.existsSync(this.storagePath);
    const stat = exists ? fs.statSync(this.storagePath) : null;
    this.lastDiskVerification = {
      verified_on_disk: Boolean(exists && stat && stat.size === Buffer.byteLength(serialized, 'utf8')),
      storage_path: this.storagePath,
      bytes: stat ? stat.size : 0,
    };
    return this.lastDiskVerification;
  }

  upsert({
    key,
    value,
    category = 'semantic',
    verified = false,
    verifiedBy = null,
    origin = 'user_dialogue',
    source = 'user_dialogue',
    sessionId = null,
    confidence = null,
  }) {
    const cleanKey = String(key || '').trim();
    const cleanValue = String(value || '').trim();
    if (!cleanKey || !cleanValue) {
      throw new Error('Memory key and value are required.');
    }

    const normalizedKey = normalizeArabicForSearch(cleanKey).toLowerCase();
    const existingIdx = this.records.findIndex(
      (r) => r.normalized_key === normalizedKey && r.status === 'active'
    );

    const isTrustedVerifier = origin !== 'user_dialogue' || Boolean(verifiedBy);
    const effectiveVerified = Boolean(verified && isTrustedVerifier);
    const verificationStatus = effectiveVerified
      ? MEMORY_VERIFICATION_STATUS.VERIFIED
      : MEMORY_VERIFICATION_STATUS.USER_ASSERTED_UNVERIFIED;
    const effectiveConfidence =
      typeof confidence === 'number'
        ? Math.max(0, Math.min(1, Number(confidence.toFixed(2))))
        : effectiveVerified
        ? 0.95
        : 0.45;

    const now = new Date().toISOString();
    let conflict = null;

    if (existingIdx !== -1) {
      const existing = this.records[existingIdx];
      if (existing.value !== cleanValue) {
        conflict = {
          conflict_id: `conf-${Date.now()}-${this.conflictLog.length + 1}`,
          key: cleanKey,
          previous_record_id: existing.id,
          previous_value: existing.value,
          previous_source: existing.source,
          new_value: cleanValue,
          new_source: source,
          detected_at: now,
          resolution: CONFLICT_STATUS.CONFLICT_DETECTED_SUPERSEDED,
        };
        this.conflictLog.push(conflict);
        existing.status = 'superseded';
        existing.verification_status = MEMORY_VERIFICATION_STATUS.CONFLICT_SUPERSEDED;
        existing.conflict_status = CONFLICT_STATUS.CONFLICT_DETECTED_SUPERSEDED;
        existing.superseded_at = now;
      } else {
        existing.updated_at = now;
        if (effectiveVerified && !existing.verified) {
          existing.verified = true;
          existing.verification_status = MEMORY_VERIFICATION_STATUS.VERIFIED;
          existing.verified_by = verifiedBy || origin;
          existing.confidence = Math.max(existing.confidence || 0.45, effectiveConfidence);
        }
        const disk = this.persist();
        return { action: 'refreshed', record: existing, conflict: null, disk_verification: disk };
      }
    }

    const record = {
      id: crypto.randomUUID
        ? crypto.randomUUID()
        : crypto.createHash('sha256').update(`${normalizedKey}:${now}`).digest('hex').slice(0, 16),
      key: cleanKey,
      normalized_key: normalizedKey,
      value: cleanValue,
      category,
      origin,
      source,
      session_id: sessionId,
      verified: effectiveVerified,
      verification_status: verificationStatus,
      verified_by: effectiveVerified ? verifiedBy || origin : null,
      confidence: effectiveConfidence,
      conflict_status: conflict ? CONFLICT_STATUS.CONFLICT_DETECTED_SUPERSEDED : CONFLICT_STATUS.NONE,
      status: 'active',
      is_session_memory: false,
      is_weight_training: false,
      conflict_from_record_id: conflict ? conflict.previous_record_id : null,
      created_at: now,
      updated_at: now,
    };

    this.records.push(record);
    const disk = this.persist();
    return {
      action: conflict ? 'updated_with_conflict_audit' : 'inserted',
      record,
      conflict,
      disk_verification: disk,
    };
  }

  editRecord(id, { key = null, value = null, verified = null, verifiedBy = 'developer_studio_edit', confidence = null } = {}) {
    const rec = this.records.find((r) => r.id === id && r.status === 'active');
    if (!rec) return null;

    const now = new Date().toISOString();
    let conflict = null;
    const newValue = value !== null && String(value).trim() ? String(value).trim() : rec.value;
    const newKey = key !== null && String(key).trim() ? String(key).trim() : rec.key;

    if (newValue !== rec.value) {
      conflict = {
        conflict_id: `conf-edit-${Date.now()}-${this.conflictLog.length + 1}`,
        key: newKey,
        previous_record_id: rec.id,
        previous_value: rec.value,
        previous_source: rec.source,
        new_value: newValue,
        new_source: verifiedBy,
        detected_at: now,
        resolution: CONFLICT_STATUS.RESOLVED_BY_EDIT,
      };
      this.conflictLog.push(conflict);
      rec.previous_value = rec.value;
      rec.value = newValue;
      rec.conflict_status = CONFLICT_STATUS.RESOLVED_BY_EDIT;
    }

    rec.key = newKey;
    rec.normalized_key = normalizeArabicForSearch(newKey).toLowerCase();
    if (typeof verified === 'boolean') {
      rec.verified = verified;
      rec.verification_status = verified
        ? MEMORY_VERIFICATION_STATUS.VERIFIED
        : MEMORY_VERIFICATION_STATUS.USER_ASSERTED_UNVERIFIED;
      rec.verified_by = verified ? verifiedBy : null;
    }
    if (typeof confidence === 'number') {
      rec.confidence = Math.max(0, Math.min(1, Number(confidence.toFixed(2))));
    } else if (rec.verified) {
      rec.confidence = Math.max(rec.confidence || 0.5, 0.95);
    }
    rec.updated_at = now;

    const disk = this.persist();
    return { record: rec, conflict, disk_verification: disk };
  }

  verify(id, { verifiedBy = 'explicit_verification' } = {}) {
    const rec = this.records.find((r) => r.id === id);
    if (!rec) return null;
    rec.verified = true;
    rec.verification_status = MEMORY_VERIFICATION_STATUS.VERIFIED;
    rec.verified_by = verifiedBy;
    rec.confidence = Math.max(rec.confidence || 0.5, 0.95);
    rec.updated_at = new Date().toISOString();
    const disk = this.persist();
    return { ...rec, disk_verification: disk };
  }

  retrieve(query, limit = 5) {
    const tokens = normalizeArabicForSearch(query)
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 1);

    if (tokens.length === 0) return [];

    const active = this.records.filter((r) => r.status === 'active');
    const scored = active.map((rec) => {
      const haystack = normalizeArabicForSearch(`${rec.key} ${rec.value} ${rec.category}`).toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (haystack.includes(tok)) score += 1;
      }
      if (rec.verified) score *= 1.15;
      return { ...rec, relevance_score: Number(score.toFixed(3)) };
    });

    return scored
      .filter((x) => x.relevance_score > 0)
      .sort((a, b) => b.relevance_score - a.relevance_score)
      .slice(0, limit);
  }

  listActive() {
    return this.records.filter((r) => r.status === 'active');
  }

  getConflictLog() {
    return [...this.conflictLog];
  }
}
