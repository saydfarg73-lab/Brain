/**
 * Layer 10C: Pluggable Inference Engine Registry
 * Ensures the brain never depends exclusively on a single paid cloud API.
 */
import { LlamaCppAdapter } from './llama_cpp_adapter.mjs';

export class EngineRegistry {
  constructor(config = {}) {
    this.engines = new Map();
    const llama = new LlamaCppAdapter(config.llama || {});

    this.register('llama.cpp-server', {
      type: 'local',
      offline_capable: true,
      generate: (req) => llama.generateViaServer(req),
      health: () => llama.healthCheck(),
    });

    this.register('llama.cpp-cli', {
      type: 'local',
      offline_capable: true,
      generate: (req) => {
        const prompt = (req.messages || []).map((m) => `${m.role}: ${m.content}`).join('\n');
        return llama.generateViaCli({ prompt, max_tokens: req.max_tokens, temperature: req.temperature });
      },
      health: async () => ({ reachable: Boolean(llama.modelPath), mode: 'cli' }),
    });
  }

  register(id, provider) {
    this.engines.set(id, provider);
  }

  listEngines() {
    return Array.from(this.engines.entries()).map(([id, p]) => ({
      id,
      type: p.type,
      offline_capable: p.offline_capable,
    }));
  }

  async generate(engineId, req) {
    const provider = this.engines.get(engineId);
    if (!provider) {
      return { ok: false, error: `Unknown inference engine: ${engineId}` };
    }
    return provider.generate(req);
  }
}
