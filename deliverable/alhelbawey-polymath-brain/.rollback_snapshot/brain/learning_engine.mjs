/**
 * Layer 6: Learning & Training Engine
 * Captures verified corrections & DPO preference pairs, runs deduplication/contamination checks,
 * and exports datasets for external GPU training. Never claims local weight updates occurred.
 */
import fs from 'node:fs';
import path from 'node:path';
import { cleanAndSplitDataset } from '../training/prepare_dataset.mjs';

export class LearningEngine {
  constructor(feedbackPath = null) {
    this.feedbackPath = feedbackPath;
    this.dpoPairs = [];
    this.sftCandidates = [];
  }

  recordCorrection({ prompt, badResponse, correctedResponse, domain = 'general', language = 'ar' }) {
    if (!prompt || !correctedResponse) {
      throw new Error('Both prompt and correctedResponse are required.');
    }

    const entry = {
      id: `corr-${Date.now()}-${this.dpoPairs.length + 1}`,
      timestamp: new Date().toISOString(),
      domain,
      language,
      prompt,
      chosen: correctedResponse,
      rejected: badResponse || null,
      applied_to_weights: false,
      note: 'Queued for external GPU QLoRA/DPO training; NOT yet applied to GGUF weights.',
    };

    if (badResponse) {
      this.dpoPairs.push(entry);
    }
    this.sftCandidates.push({
      id: entry.id,
      prompt,
      response: correctedResponse,
      domain,
      language,
      license: 'Apache-2.0',
      source: 'user_verified_correction',
    });

    if (this.feedbackPath) {
      fs.mkdirSync(path.dirname(this.feedbackPath), { recursive: true });
      fs.appendFileSync(this.feedbackPath, JSON.stringify(entry) + '\n');
    }

    return entry;
  }

  prepareTrainingBatch(benchmarkPrompts = []) {
    return cleanAndSplitDataset(this.sftCandidates, benchmarkPrompts);
  }

  getStatus() {
    return {
      sft_candidates_queued: this.sftCandidates.length,
      dpo_pairs_queued: this.dpoPairs.length,
      weights_retrained: false,
      requires_external_gpu: true,
    };
  }
}
