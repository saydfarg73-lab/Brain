/**
 * Layer 4: Long-Term Memory
 * Structured, persistent, verifiable, conflict-detecting memory store.
 * Explicitly separated from model weight training (is_weight_training = false).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeArabicForSearch } from './language_core.mjs';

export class LongTermMemory {
  constructor(storagePath = null) {
    this.storagePath = storagePath;
    this.records = [];
    if (this.storagePath) {
      this.load();
    }
  }

  load() {
    if (!this.storagePath || !fs.existsSync(this.storagePath)) return;
    const lines = fs.readFileSync(this.storagePath, 'utf8').split('\n').filter(Boolean);
    this.records = lines.map((line) => JSON.parse(line));
  }

  persist() {
    if (!this.storagePath) return;
    fs.mkdirSync(path.dirname(this.storagePath), { recursive: true });
    fs.writeFileSync(this.storagePath, this.records.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }

  upsert({ key, value, category = 'semantic', verified = false, source = 'user_dialogue' }) {
    const normalizedKey = normalizeArabicForSearch(key).toLowerCase();
    const existingIdx = this.records.findIndex(
      (r) => r.normalized_key === normalizedKey && r.status === 'active'
    );

    const now = new Date().toISOString();
    let conflict = null;

    if (existingIdx !== -1) {
      const existing = this.records[existingIdx];
      if (existing.value !== value) {
        conflict = {
          previous_value: existing.value,
          new_value: value,
          resolution: 'superseded_by_newer_record',
        };
        existing.status = 'superseded';
        existing.superseded_at = now;
      } else {
        existing.updated_at = now;
        existing.verified = existing.verified || verified;
        this.persist();
        return { action: 'refreshed', record: existing, conflict: null };
      }
    }

    const record = {
      id: crypto.randomUUID ? crypto.randomUUID() : crypto.createHash('sha256').update(`${normalizedKey}:${now}`).digest('hex').slice(0, 16),
      key,
      normalized_key: normalizedKey,
      value,
      category,
      verified,
      source,
      status: 'active',
      is_weight_training: false,
      created_at: now,
      updated_at: now,
    };

    this.records.push(record);
    this.persist();
    return { action: conflict ? 'updated_with_conflict_audit' : 'inserted', record, conflict };
  }

  verify(id) {
    const rec = this.records.find((r) => r.id === id);
    if (!rec) return null;
    rec.verified = true;
    rec.updated_at = new Date().toISOString();
    this.persist();
    return rec;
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
}
