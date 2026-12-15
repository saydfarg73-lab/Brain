#!/usr/bin/env node
/**
 * Real Before/After GGUF Model Benchmark Runner via llama.cpp (llama-server).
 * Run twice on Termux or workstation:
 *   1) Against baseline Qwen3-1.7B: LABEL=before_qwen3_1.7b LLAMA_SERVER_URL=http://127.0.0.1:8080 node tests/llama_eval_runner.mjs
 *   2) Against candidate Qwen3-4B + LoRA: LABEL=after_qwen3_4b_lora LLAMA_SERVER_URL=http://127.0.0.1:8089 node tests/llama_eval_runner.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AlhelbaweyPolymathBrain } from '../brain/index.mjs';
import { LlamaCppAdapter } from '../inference/llama_cpp_adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function main() {
  const label = process.env.LABEL || 'baseline_run';
  const serverUrl = process.env.LLAMA_SERVER_URL || 'http://127.0.0.1:8089';
  const llama = new LlamaCppAdapter({ serverUrl });
  const health = await llama.healthCheck();

  if (!health.reachable) {
    console.error(`Cannot run GGUF eval: llama-server is not reachable at ${serverUrl}.`);
    console.error('Start it first with: bash inference/termux_llama_server.sh <model.gguf> 8089');
    process.exit(2);
  }

  const casesData = JSON.parse(fs.readFileSync(path.join(__dirname, 'test_cases.json'), 'utf8'));
  const brain = new AlhelbaweyPolymathBrain({
    rootDir,
    engineConfig: { llama: { serverUrl } },
  });

  const rows = [];
  for (const tc of casesData.cases) {
    const prompt = tc.prompt || (tc.turns ? tc.turns[0] : tc.recall_query);
    const t0 = performance.now();
    const res = await brain.processQuery({
      query: prompt,
      sessionId: `eval-${label}-${tc.id}`,
      useLiveEngine: true,
    });
    rows.push({
      id: tc.id,
      category: tc.category,
      used_live_llm: res.layers.inference_engine.used_live_llm,
      latency_ms: Number((performance.now() - t0).toFixed(2)),
      reply_preview: res.reply.slice(0, 300),
      truth_gate: res.layers.safety_truthfulness.passed_truth_gate,
    });
  }

  const outFile = path.join(__dirname, `EVAL_${label}.json`);
  fs.writeFileSync(
    outFile,
    JSON.stringify({ label, serverUrl, timestamp: new Date().toISOString(), rows }, null, 2)
  );
  console.log(`Saved real GGUF evaluation log to ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
