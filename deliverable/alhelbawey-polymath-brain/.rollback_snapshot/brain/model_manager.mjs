/**
 * Layer 9: Model & Weights Manager
 * Manages active vs canary candidate models, SHA-256 verification state,
 * non-destructive protection of Qwen3-1.7B, and rollback tracking.
 */
import fs from 'node:fs';
import path from 'node:path';
import { verifyGgufFile } from '../weights/verify_weights.mjs';

export class ModelManager {
  constructor(manifestPath) {
    this.manifestPath = manifestPath;
    this.manifest = fs.existsSync(manifestPath)
      ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      : { models: [], lora_adapters: [] };
    this.activeModelId = 'qwen3-1.7b-baseline';
    this.previousModelId = null;
    this.canaryModelId = 'qwen3-4b-mobile-candidate';
  }

  listModels() {
    return this.manifest.models || [];
  }

  getActiveModel() {
    return this.listModels().find((m) => m.id === this.activeModelId) || null;
  }

  async verifyLocalWeights(filePath, expectedSha256 = null) {
    return verifyGgufFile(filePath, expectedSha256);
  }

  promoteCandidate(candidateId, { testsPassed = false, weightsVerified = false } = {}) {
    if (!testsPassed || !weightsVerified) {
      return {
        promoted: false,
        reason: 'Promotion blocked: acceptance tests and SHA-256 weight verification must both pass first.',
        active_model: this.activeModelId,
      };
    }
    const exists = this.listModels().some((m) => m.id === candidateId);
    if (!exists) {
      return { promoted: false, reason: `Unknown model id: ${candidateId}` };
    }
    this.previousModelId = this.activeModelId;
    this.activeModelId = candidateId;
    return {
      promoted: true,
      active_model: this.activeModelId,
      previous_stable_model: this.previousModelId,
    };
  }

  rollback() {
    if (!this.previousModelId) {
      return {
        rolled_back: false,
        active_model: this.activeModelId,
        note: 'Already on baseline qwen3-1.7b-baseline; baseline is protected from deletion.',
      };
    }
    const target = this.previousModelId;
    this.previousModelId = this.activeModelId;
    this.activeModelId = target;
    return {
      rolled_back: true,
      active_model: this.activeModelId,
    };
  }
}
