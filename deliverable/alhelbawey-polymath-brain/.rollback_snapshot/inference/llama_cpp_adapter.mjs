/**
 * Layer 10B: llama.cpp Inference Adapter (HTTP Server & CLI)
 * Supports local llama-server (OpenAI-compatible /v1/chat/completions) and llama-cli subprocess.
 */
import { spawn } from 'node:child_process';

export class LlamaCppAdapter {
  constructor(config = {}) {
    this.serverUrl = config.serverUrl || process.env.LLAMA_SERVER_URL || 'http://127.0.0.1:8089';
    this.cliBin = config.cliBin || process.env.LLAMA_CLI_BIN || 'llama-cli';
    this.modelPath = config.modelPath || process.env.LLAMA_MODEL_PATH || null;
    this.loraPath = config.loraPath || process.env.LLAMA_LORA_PATH || null;
    this.timeoutMs = config.timeoutMs || 15000;
  }

  async healthCheck() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const res = await fetch(`${this.serverUrl}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return { reachable: false, status: res.status };
      const body = await res.json().catch(() => ({}));
      return { reachable: true, status: res.status, details: body };
    } catch (err) {
      clearTimeout(timer);
      return { reachable: false, error: err?.message || 'Connection refused' };
    }
  }

  async generateViaServer({ messages, max_tokens = 1024, temperature = 0.2 }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.serverUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages,
          max_tokens,
          temperature,
          stream: false,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        return { ok: false, error: `llama-server HTTP ${res.status}` };
      }
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || '';
      return {
        ok: Boolean(text),
        text,
        model: data?.model || 'llama.cpp-local',
        usage: data?.usage || null,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        error: `llama-server unreachable at ${this.serverUrl}: ${err?.message || 'error'}`,
      };
    }
  }

  async generateViaCli({ prompt, max_tokens = 512, temperature = 0.2, ctxSize = 8192 }) {
    if (!this.modelPath) {
      return { ok: false, error: 'LLAMA_MODEL_PATH not configured for CLI fallback.' };
    }
    const args = [
      '-m',
      this.modelPath,
      '-c',
      String(ctxSize),
      '-n',
      String(max_tokens),
      '--temp',
      String(temperature),
      '-p',
      prompt,
      '--no-display-prompt',
    ];
    if (this.loraPath) {
      args.push('--lora', this.loraPath);
    }

    return new Promise((resolve) => {
      const child = spawn(this.cliBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d) => (stdout += d.toString()));
      child.stderr.on('data', (d) => (stderr += d.toString()));
      child.on('error', (err) => resolve({ ok: false, error: err.message }));
      child.on('close', (code) => {
        if (code === 0 && stdout.trim()) {
          resolve({ ok: true, text: stdout.trim(), model: this.modelPath });
        } else {
          resolve({ ok: false, error: stderr.trim() || `llama-cli exited with code ${code}` });
        }
      });
    });
  }
}
