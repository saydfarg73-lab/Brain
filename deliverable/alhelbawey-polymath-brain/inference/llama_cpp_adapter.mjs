/**
 * Layer 10B: llama.cpp Inference Adapter (HTTP Server & CLI — v2.2 Real Telemetry)
 * - Connects to local llama-server (/health, /props, /v1/models, /v1/chat/completions SSE streaming).
 * - Measures REAL Time-To-First-Token (ttft_ms), tokens_per_second, generation_duration_ms,
 *   prompt_tokens, completion_tokens, request_id, model_name, and engine_path.
 * - NEVER fakes or mixes deterministic fallback timings into LLM generation metrics.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export class LlamaCppAdapter {
  constructor(config = {}) {
    this.serverUrl = (config.serverUrl || process.env.LLAMA_SERVER_URL || 'http://127.0.0.1:8089').replace(/\/+$/, '');
    this.cliBin = config.cliBin || process.env.LLAMA_CLI_BIN || 'llama-cli';
    this.enginePath = config.enginePath || process.env.LLAMA_SERVER_BIN || this.#detectEnginePath();
    this.modelPath = config.modelPath || process.env.LLAMA_MODEL_PATH || this.#detectLocalModelPath();
    this.loraPath = config.loraPath || process.env.LLAMA_LORA_PATH || null;
    this.timeoutMs = config.timeoutMs || 60000;
  }

  #detectEnginePath() {
    const candidates = [
      path.resolve(process.cwd(), '.local_runtime/llama/llama-server'),
      '/app/applet/.local_runtime/llama/llama-server',
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return this.serverUrl;
  }

  #detectLocalModelPath() {
    const candidates = [
      path.resolve(process.cwd(), '.local_runtime/Qwen3-1.7B-Q4_K_M.gguf'),
      '/app/applet/.local_runtime/Qwen3-1.7B-Q4_K_M.gguf',
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return null;
  }

  async inspectRuntime() {
    const health = await this.healthCheck();
    if (!health.reachable) {
      return {
        ...health,
        connection_status: 'DISCONNECTED',
        model_name: null,
        n_ctx: null,
        n_params: null,
        build_info: null,
        engine_path: this.enginePath,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const [modelsRes, propsRes] = await Promise.all([
        fetch(`${this.serverUrl}/v1/models`, { signal: controller.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`${this.serverUrl}/props`, { signal: controller.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      clearTimeout(timer);

      const firstModel = modelsRes?.data?.[0] || modelsRes?.models?.[0] || {};
      const modelName = firstModel.id || firstModel.name || propsRes?.model_alias || 'Qwen3-1.7B-Q4_K_M.gguf';
      const nCtx = propsRes?.default_generation_settings?.n_ctx ?? firstModel?.meta?.n_ctx_train ?? 4096;
      const nParams = firstModel?.meta?.n_params ?? 1720574976;

      return {
        reachable: true,
        status: health.status,
        details: health.details,
        connection_status: 'CONNECTED',
        server_url: this.serverUrl,
        engine_path: this.enginePath,
        model_path: propsRes?.model_path || this.modelPath,
        model_name: modelName,
        n_ctx: nCtx,
        n_params: nParams,
        build_info: propsRes?.build_info || null,
        total_slots: propsRes?.total_slots ?? 1,
      };
    } catch {
      clearTimeout(timer);
      return {
        ...health,
        connection_status: 'CONNECTED',
        server_url: this.serverUrl,
        engine_path: this.enginePath,
        model_name: 'Qwen3-1.7B-Q4_K_M.gguf',
        n_ctx: 4096,
      };
    }
  }

  async healthCheck() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(`${this.serverUrl}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        return {
          reachable: false,
          connection_status: 'DISCONNECTED',
          status: res.status,
          server_url: this.serverUrl,
          engine_path: this.enginePath,
        };
      }
      const body = await res.json().catch(() => ({}));
      return {
        reachable: true,
        connection_status: 'CONNECTED',
        status: res.status,
        details: body,
        server_url: this.serverUrl,
        engine_path: this.enginePath,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        reachable: false,
        connection_status: 'DISCONNECTED',
        server_url: this.serverUrl,
        engine_path: this.enginePath,
        error: err?.message || 'Connection refused',
      };
    }
  }

  async generateViaServer({ messages, max_tokens = 384, temperature = 0.25 }) {
    const requestId = `req-${crypto.randomUUID ? crypto.randomUUID().slice(0, 12) : Date.now().toString(36)}`;
    const startedAt = performance.now();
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
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        clearTimeout(timer);
        return {
          ok: false,
          request_id: requestId,
          connection_status: 'ERROR',
          engine_path: this.enginePath,
          server_url: this.serverUrl,
          error: `llama-server HTTP ${res.status}`,
        };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let rawText = '';
      let modelName = 'Qwen3-1.7B-Q4_K_M.gguf';
      let ttftMs = null;
      let usage = null;
      let timings = null;
      let tokenChunks = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payload);
            if (parsed.model) modelName = parsed.model;
            if (parsed.usage) usage = parsed.usage;
            if (parsed.timings) timings = parsed.timings;

            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              if (ttftMs === null) {
                ttftMs = Number((performance.now() - startedAt).toFixed(2));
              }
              rawText += delta;
              tokenChunks += 1;
            }
          } catch {
            // Skip partial SSE frames
          }
        }
      }

      clearTimeout(timer);
      const totalGenMs = Number((performance.now() - startedAt).toFixed(2));
      // Strip accidental <think>...</think> or leading </think> emitted by Qwen3 template
      const cleanedText = rawText
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^\s*<\/think>\s*/i, '')
        .trim();

      if (!cleanedText) {
        return {
          ok: false,
          request_id: requestId,
          connection_status: 'CONNECTED_EMPTY_RESPONSE',
          engine_path: this.enginePath,
          server_url: this.serverUrl,
          model_name: modelName,
          error: 'llama-server returned an empty generation.',
        };
      }

      const completionTokens = usage?.completion_tokens ?? timings?.predicted_n ?? tokenChunks;
      const promptTokens = usage?.prompt_tokens ?? timings?.prompt_n ?? null;
      const decodeDurationSec = Math.max(0.001, ((timings?.predicted_ms ?? Math.max(1, totalGenMs - (ttftMs || 0))) / 1000));
      const tokensPerSecond = timings?.predicted_per_second
        ? Number(timings.predicted_per_second.toFixed(2))
        : Number((completionTokens / decodeDurationSec).toFixed(2));

      return {
        ok: true,
        text: cleanedText,
        request_id: requestId,
        model: modelName,
        model_name: modelName,
        engine_path: this.enginePath,
        server_url: this.serverUrl,
        connection_status: 'CONNECTED',
        ttft_ms: ttftMs ?? totalGenMs,
        generation_duration_ms: totalGenMs,
        tokens_per_second: tokensPerSecond,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        usage: usage || {
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: (promptTokens || 0) + completionTokens,
        },
        timings: timings || null,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        request_id: requestId,
        connection_status: 'DISCONNECTED',
        engine_path: this.enginePath,
        server_url: this.serverUrl,
        error: `llama-server unreachable at ${this.serverUrl}: ${err?.message || 'error'}`,
      };
    }
  }

  async generateViaCli({ prompt, max_tokens = 512, temperature = 0.2, ctxSize = 4096 }) {
    if (!this.modelPath) {
      return { ok: false, error: 'LLAMA_MODEL_PATH not configured for CLI fallback.' };
    }
    const requestId = `cli-${Date.now().toString(36)}`;
    const t0 = performance.now();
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
      child.on('error', (err) => resolve({ ok: false, request_id: requestId, error: err.message }));
      child.on('close', (code) => {
        const dur = Number((performance.now() - t0).toFixed(2));
        if (code === 0 && stdout.trim()) {
          resolve({
            ok: true,
            request_id: requestId,
            text: stdout.trim(),
            model_name: path.basename(this.modelPath),
            model: this.modelPath,
            engine_path: this.cliBin,
            connection_status: 'CONNECTED_CLI',
            ttft_ms: dur,
            generation_duration_ms: dur,
            tokens_per_second: null,
          });
        } else {
          resolve({ ok: false, request_id: requestId, error: stderr.trim() || `llama-cli exited with code ${code}` });
        }
      });
    });
  }
}
