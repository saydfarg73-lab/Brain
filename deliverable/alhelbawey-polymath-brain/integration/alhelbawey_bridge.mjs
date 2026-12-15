/**
 * Non-destructive Integration Bridge for ALHELBAWEY AI SOFTWARE FACTORY – ATYA LEGAL MIND.
 * Operates in isolated sandbox/canary mode so existing Qwen3-1.7B weights, memory,
 * and platform files are NEVER overwritten or deleted.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AlhelbaweyPolymathBrain } from '../brain/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createAlhelbaweyBridge(options = {}) {
  const sandboxDir = options.sandboxDir || path.resolve(__dirname, '../.sandbox_state');
  const brain = new AlhelbaweyPolymathBrain({
    rootDir: path.resolve(__dirname, '..'),
    memoryPath: path.join(sandboxDir, 'polymath_memory.jsonl'),
    feedbackPath: path.join(sandboxDir, 'dpo_feedback.jsonl'),
    engineConfig: {
      llama: {
        serverUrl: options.llamaServerUrl || process.env.LLAMA_SERVER_URL || 'http://127.0.0.1:8089',
      },
    },
  });

  return {
    brain,
    async handlePlatformRequest({ message, sessionId = 'atya-default', history = [], mode = 'canary' }) {
      const result = await brain.processQuery({
        query: message,
        sessionId,
        history,
        useLiveEngine: mode !== 'deterministic_only',
      });
      return {
        platform: 'ALHELBAWEY AI SOFTWARE FACTORY – ATYA LEGAL MIND',
        integration_mode: mode,
        baseline_preserved: true,
        ...result,
      };
    },
  };
}
