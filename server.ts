import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';

// Import real deliverable modules directly
import { AlhelbaweyPolymathBrain } from './deliverable/alhelbawey-polymath-brain/brain/index.mjs';
import { ChatDevelopmentStudio } from './deliverable/alhelbawey-polymath-brain/brain/chat_development_studio.mjs';
import { LongTermMemory } from './deliverable/alhelbawey-polymath-brain/brain/long_term_memory.mjs';
import { LearningEngine } from './deliverable/alhelbawey-polymath-brain/brain/learning_engine.mjs';
import { auditResponseTruthfulness } from './deliverable/alhelbawey-polymath-brain/brain/safety_truthfulness.mjs';
import {
  calculateIRR,
  finalizeReasoningWithAudit,
  buildReasoningPlan,
} from './deliverable/alhelbawey-polymath-brain/brain/reasoning_engine.mjs';
import { LlamaCppAdapter } from './deliverable/alhelbawey-polymath-brain/inference/llama_cpp_adapter.mjs';
import { runAcceptanceSuite } from './deliverable/alhelbawey-polymath-brain/tests/run_acceptance_tests.mjs';
import { runCorrectiveV2Suite } from './deliverable/alhelbawey-polymath-brain/tests/test_corrective_v2.mjs';
import { runDisciplineSuite } from './deliverable/alhelbawey-polymath-brain/tests/run_discipline_suite.mjs';
import { runNaturalDialogueTests } from './deliverable/alhelbawey-polymath-brain/tests/natural_dialogue/run_natural_dialogue_tests.mjs';
import { runDialectBenchmarks } from './deliverable/alhelbawey-polymath-brain/tests/dialects/run_dialect_tests.mjs';
import { runMultilingualTests } from './deliverable/alhelbawey-polymath-brain/tests/multilingual/run_multilingual_tests.mjs';
import { buildLanguageAndDialogueReports } from './deliverable/alhelbawey-polymath-brain/reports/generate_reports.mjs';
import { estimateMemoryProfile } from './deliverable/alhelbawey-polymath-brain/inference/context_budget.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DELIVERABLE_ROOT = path.resolve(__dirname, 'deliverable/alhelbawey-polymath-brain');
const SANDBOX_STATE_DIR = path.join(DELIVERABLE_ROOT, '.sandbox_state');
const LLAMA_BIN = path.resolve(__dirname, '.local_runtime/llama/llama-server');
const LOCAL_GGUF_PATHS = [
  '/tmp/alhelbawey_runtime/Qwen3-1.7B-Q4_K_M.gguf',
  path.resolve(__dirname, '.local_runtime/Qwen3-1.7B-Q4_K_M.gguf'),
];

function resolveLlamaModelPath(): string {
  for (const p of LOCAL_GGUF_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  return LOCAL_GGUF_PATHS[0];
}

const brainInstance = new AlhelbaweyPolymathBrain({
  rootDir: DELIVERABLE_ROOT,
  memoryPath: path.join(SANDBOX_STATE_DIR, 'workbench_memory.jsonl'),
  feedbackPath: path.join(SANDBOX_STATE_DIR, 'workbench_dpo_feedback.jsonl'),
});

const chatStudio = new ChatDevelopmentStudio({
  brain: brainInstance,
  storageDir: SANDBOX_STATE_DIR,
});

async function ensureLocalLlamaServer() {
  const adapter = new LlamaCppAdapter();
  const h = await adapter.healthCheck();
  if (h.reachable) return;
  const modelPath = resolveLlamaModelPath();
  if (!fs.existsSync(LLAMA_BIN) || !fs.existsSync(modelPath)) return;

  try {
    try {
      fs.chmodSync(LLAMA_BIN, 0o755);
    } catch {
      // Ignore chmod error if read-only
    }
    const outFd = fs.openSync('/tmp/llama-server.log', 'a');
    const child = spawn(
      LLAMA_BIN,
      [
        '-m',
        modelPath,
        '--host',
        '127.0.0.1',
        '--port',
        '8089',
        '-c',
        '4096',
        '-t',
        '2',
        '--reasoning-budget',
        '0',
        '--alias',
        'Qwen3-1.7B-Q4_K_M.gguf',
      ],
      { detached: true, stdio: ['ignore', outFd, outFd] }
    );
    child.unref();

    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const chk = await adapter.healthCheck();
      if (chk.reachable) break;
    }
  } catch {
    // Non-fatal if binary cannot spawn
  }
}

function getRealProcessMemorySnapshot() {
  const nodeMem = process.memoryUsage();
  const totalMb = Number((os.totalmem() / (1024 * 1024)).toFixed(1));
  let freeOrAvailMb = Number((os.freemem() / (1024 * 1024)).toFixed(1));

  try {
    const meminfo = fs.readFileSync('/proc/meminfo', 'utf8');
    const availMatch = meminfo.match(/MemAvailable:\s+(\d+)\s+kB/);
    if (availMatch) freeOrAvailMb = Number((Number(availMatch[1]) / 1024).toFixed(1));
  } catch {
    // Fallback to os.freemem
  }

  let llamaPid = null;
  let llamaRssMb = null;
  try {
    const pgrepOut = execSync('pgrep -f "llama-server" | head -n 1', { encoding: 'utf8' }).trim();
    if (pgrepOut) {
      llamaPid = Number(pgrepOut);
      const statusText = fs.readFileSync(`/proc/${llamaPid}/status`, 'utf8');
      const rssMatch = statusText.match(/VmRSS:\s+(\d+)\s+kB/);
      if (rssMatch) {
        llamaRssMb = Number((Number(rssMatch[1]) / 1024).toFixed(1));
      }
    }
  } catch {
    // llama-server process not running
  }

  return {
    os_total_ram_mb: totalMb,
    os_available_ram_mb: freeOrAvailMb,
    node_pid: process.pid,
    node_rss_mb: Number((nodeMem.rss / (1024 * 1024)).toFixed(2)),
    node_heap_used_mb: Number((nodeMem.heapUsed / (1024 * 1024)).toFixed(2)),
    llama_server_pid: llamaPid,
    llama_server_rss_mb: llamaRssMb,
  };
}

async function buildLiveBrainStatus() {
  const adapter = new LlamaCppAdapter();
  const runtime = await adapter.inspectRuntime();
  const mem = getRealProcessMemorySnapshot();
  const activeMem = brainInstance.memory.listActive();

    const modelPath = resolveLlamaModelPath();
    const modelExists = fs.existsSync(modelPath);
  return {
    checked_at: new Date().toISOString(),
    runtime: {
      connection_status: runtime.connection_status,
      reachable: runtime.reachable,
      generation_mode_default: runtime.reachable ? 'LIVE_LLM_GENERATION' : 'OFFLINE_DETERMINISTIC_FALLBACK',
      model_name: runtime.model_name || (modelExists ? 'Qwen3-1.7B-Q4_K_M.gguf' : null),
      model_path: runtime.model_path || (modelExists ? modelPath : null),
      model_size_bytes: modelExists ? fs.statSync(modelPath).size : null,
      engine_path: runtime.engine_path,
      server_url: runtime.server_url,
      n_ctx: runtime.n_ctx ?? null,
      n_params: runtime.n_params ?? null,
      build_info: runtime.build_info ?? null,
    },
    resources: mem,
    memory_store: {
      active_count: activeMem.length,
      verified_count: activeMem.filter((m) => m.verified).length,
      unverified_count: activeMem.filter((m) => !m.verified).length,
      conflicts_count: brainInstance.memory.getConflictLog().length,
      disk_verification: brainInstance.memory.lastDiskVerification,
    },
    learning_pipeline: brainInstance.learning.getStatus(),
    chat_studio: chatStudio.getSummary(),
  };
}

function walkDeliverableFiles(dir = DELIVERABLE_ROOT) {
  let out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === '.sandbox_state' || ent.name === '.rollback_snapshot' || ent.name === 'node_modules') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out = out.concat(walkDeliverableFiles(full));
    } else {
      out.push(full);
    }
  }
  return out.sort();
}

function regenerateSha256Sums() {
  const files = walkDeliverableFiles().filter((f) => path.basename(f) !== 'SHA256SUMS.txt');
  const lines = files.map((f) => {
    const hash = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    const rel = path.relative(DELIVERABLE_ROOT, f).replace(/\\/g, '/');
    return `${hash}  ${rel}`;
  });
  const outPath = path.join(DELIVERABLE_ROOT, 'SHA256SUMS.txt');
  fs.writeFileSync(outPath, lines.join('\n') + '\n');
  return lines.length;
}

function safeResolveDeliverablePath(relPath: string): string | null {
  const cleaned = String(relPath || '').replace(/^\/+/, '');
  const target = path.resolve(DELIVERABLE_ROOT, cleaned);
  if (!target.startsWith(DELIVERABLE_ROOT + path.sep) && target !== DELIVERABLE_ROOT) {
    return null;
  }
  return target;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/brain/status', async (_req, res) => {
    try {
      res.json(await buildLiveBrainStatus());
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to read live brain status' });
    }
  });

  app.get('/api/overview', async (_req, res) => {
    try {
      const modelManifest = JSON.parse(fs.readFileSync(path.join(DELIVERABLE_ROOT, 'MODEL_MANIFEST.json'), 'utf8'));
      const datasetManifest = JSON.parse(fs.readFileSync(path.join(DELIVERABLE_ROOT, 'DATASET_MANIFEST.json'), 'utf8'));
      const loraSpec = JSON.parse(fs.readFileSync(path.join(DELIVERABLE_ROOT, 'weights/LORA_ADAPTER_SPEC.json'), 'utf8'));
      const testResultsPath = path.join(DELIVERABLE_ROOT, 'tests/RESULTS.json');
      const testResults = fs.existsSync(testResultsPath) ? JSON.parse(fs.readFileSync(testResultsPath, 'utf8')) : null;
      const matrixPath = path.join(DELIVERABLE_ROOT, 'reports/language_dialect_matrix.json');
      const languageDialectMatrix = fs.existsSync(matrixPath) ? JSON.parse(fs.readFileSync(matrixPath, 'utf8')) : null;
      const ndResultsPath = path.join(DELIVERABLE_ROOT, 'tests/natural_dialogue/RESULTS.json');
      const naturalDialogueResults = fs.existsSync(ndResultsPath)
        ? JSON.parse(fs.readFileSync(ndResultsPath, 'utf8'))
        : null;
      const v2ResultsPath = path.join(DELIVERABLE_ROOT, 'tests/V2_VERIFICATION_RESULTS.json');
      const v2VerificationResults = fs.existsSync(v2ResultsPath)
        ? JSON.parse(fs.readFileSync(v2ResultsPath, 'utf8'))
        : null;
      const disciplineResultsPath = path.join(DELIVERABLE_ROOT, 'tests/DISCIPLINE_RESULTS.json');
      const disciplineResults = fs.existsSync(disciplineResultsPath)
        ? JSON.parse(fs.readFileSync(disciplineResultsPath, 'utf8'))
        : null;
      const defectsPath = path.join(DELIVERABLE_ROOT, 'reports/defects_and_fixes_register.json');
      const defectsRegister = fs.existsSync(defectsPath) ? JSON.parse(fs.readFileSync(defectsPath, 'utf8')) : null;

      const files = walkDeliverableFiles().map((f) => {
        const stat = fs.statSync(f);
        const rel = path.relative(DELIVERABLE_ROOT, f).replace(/\\/g, '/');
        const sha256 = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
        return { path: rel, size_bytes: stat.size, sha256 };
      });

      const runtimeStatus = await buildLiveBrainStatus();

      res.json({
        modelManifest,
        datasetManifest,
        loraSpec,
        testResults,
        v2VerificationResults,
        disciplineResults,
        defectsRegister,
        languageDialectMatrix,
        naturalDialogueResults,
        files,
        memoryCount: brainInstance.memory.listActive().length,
        memoryConflictsCount: brainInstance.memory.getConflictLog().length,
        learningStatus: brainInstance.learning.getStatus(),
        chatStudioSummary: chatStudio.getSummary(),
        runtimeStatus,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to load deliverable overview' });
    }
  });

  app.get('/api/files/read', (req, res) => {
    const rel = String(req.query.path || '');
    const resolved = safeResolveDeliverablePath(rel);
    if (!resolved || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      return res.status(404).json({ error: 'File not found in deliverable package' });
    }
    res.json({ path: rel, content: fs.readFileSync(resolved, 'utf8') });
  });

  app.post('/api/brain/query', async (req, res) => {
    try {
      const { query, sessionId = 'workbench-session', llamaServerUrl = '', useLiveEngine = true } = req.body || {};
      if (!query || typeof query !== 'string') {
        return res.status(400).json({ error: 'Query text is required.' });
      }
      if (llamaServerUrl && typeof llamaServerUrl === 'string' && llamaServerUrl.trim()) {
        const custom = new LlamaCppAdapter({ serverUrl: llamaServerUrl.trim() });
        brainInstance.engines.register('llama.cpp-server', {
          type: 'local',
          offline_capable: true,
          generate: (r: any) => custom.generateViaServer(r),
          health: () => custom.healthCheck(),
          inspect: () => custom.inspectRuntime(),
        });
      }

      const result = await brainInstance.processQuery({
        query,
        sessionId,
        useLiveEngine: Boolean(useLiveEngine),
      });
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Brain processing failed' });
    }
  });

  app.get('/api/brain/memory', (_req, res) => {
    res.json({
      records: brainInstance.memory.listActive(),
      conflicts: brainInstance.memory.getConflictLog(),
      disk_verification: brainInstance.memory.lastDiskVerification,
    });
  });

  app.post('/api/brain/memory', (req, res) => {
    try {
      const { key, value, category = 'semantic', verified = true, confidence } = req.body || {};
      if (!key || !value) {
        return res.status(400).json({ error: 'key and value are required' });
      }
      const result = (brainInstance.memory as any).upsert({
        key: String(key),
        value: String(value),
        category: String(category),
        verified: Boolean(verified),
        verifiedBy: verified ? 'workbench_manual_confirmation' : null,
        origin: verified ? 'workbench_manual_entry' : 'user_dialogue',
        source: 'workbench_manual_entry',
        confidence: typeof confidence === 'number' ? confidence : undefined,
      });
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to save memory' });
    }
  });

  app.post('/api/brain/correction', (req, res) => {
    try {
      const { prompt, badResponse, correctedResponse, domain = 'general', language = 'ar' } = req.body || {};
      if (!prompt || !correctedResponse) {
        return res.status(400).json({ error: 'prompt and correctedResponse are required' });
      }
      const entry = brainInstance.learning.recordCorrection({
        prompt,
        badResponse,
        correctedResponse,
        domain,
        language,
      });
      res.json({ entry, learningStatus: brainInstance.learning.getStatus() });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to record correction' });
    }
  });

  // Complete Chat Development Studio API
  app.get('/api/chat/sessions', (_req, res) => {
    res.json({
      sessions: chatStudio.listSessions(),
      summary: chatStudio.getSummary(),
    });
  });

  app.post('/api/chat/sessions', (req, res) => {
    const { title, focusDomain = 'general', targetDialect = 'auto' } = req.body || {};
    const session = chatStudio.createSession({ title, focusDomain, targetDialect });
    res.json({ session, summary: chatStudio.getSummary() });
  });

  app.get('/api/chat/sessions/:id', (req, res) => {
    const session = chatStudio.getSession(req.params.id);
    if (!session) return res.status(404).json({ error: 'Chat session not found' });
    res.json({
      session,
      summary: chatStudio.getSummary(),
      memory: brainInstance.memory.listActive(),
      conflicts: brainInstance.memory.getConflictLog(),
    });
  });

  app.delete('/api/chat/sessions/:id', (req, res) => {
    const deleted = chatStudio.deleteSession(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Chat session not found' });
    res.json({ deleted: true, summary: chatStudio.getSummary() });
  });

  app.post('/api/chat/sessions/:id/messages', async (req, res) => {
    try {
      const { message, llamaServerUrl = '', useLiveEngine = true } = req.body || {};
      const out = await chatStudio.sendMessage({
        sessionId: req.params.id,
        message,
        llamaServerUrl,
        useLiveEngine: Boolean(useLiveEngine),
      });
      res.json({
        ...out,
        summary: chatStudio.getSummary(),
        memory: brainInstance.memory.listActive(),
        conflicts: brainInstance.memory.getConflictLog(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to process chat turn' });
    }
  });

  app.post('/api/chat/sessions/:id/turns/:turnId/feedback', (req, res) => {
    try {
      const { action, correctedReply = '', note = '', domainOverride = null } = req.body || {};
      const out = chatStudio.submitTurnFeedback({
        sessionId: req.params.id,
        turnId: req.params.turnId,
        action,
        correctedReply,
        note,
        domainOverride,
      });
      res.json({
        ...out,
        summary: chatStudio.getSummary(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Feedback submission failed' });
    }
  });

  app.post('/api/chat/learning/:recordId/rollback', (req, res) => {
    try {
      const { reason = 'developer_studio_rollback' } = req.body || {};
      const out = chatStudio.rollbackLearningRecord(req.params.recordId, reason);
      res.json({
        ...out,
        summary: chatStudio.getSummary(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Rollback failed' });
    }
  });

  app.get('/api/chat/memory', (_req, res) => {
    res.json({
      records: brainInstance.memory.listActive(),
      conflicts: brainInstance.memory.getConflictLog(),
      disk_verification: brainInstance.memory.lastDiskVerification,
    });
  });

  app.post('/api/chat/memory', (req, res) => {
    try {
      const { key, value, category = 'semantic', verified = false, sessionId = null, confidence } = req.body || {};
      if (!key || !value) {
        return res.status(400).json({ error: 'key and value are required' });
      }
      const result = (brainInstance.memory as any).upsert({
        key: String(key),
        value: String(value),
        category: String(category),
        verified: Boolean(verified),
        verifiedBy: verified ? 'developer_studio_confirmation' : null,
        origin: verified ? 'manual_studio_verified' : 'user_dialogue',
        source: sessionId ? `chat_studio:${sessionId}` : 'chat_studio_manual',
        sessionId,
        confidence: typeof confidence === 'number' ? confidence : undefined,
      });
      res.json({
        ...result,
        records: brainInstance.memory.listActive(),
        conflicts: brainInstance.memory.getConflictLog(),
        summary: chatStudio.getSummary(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Memory write failed' });
    }
  });

  app.post('/api/chat/memory/:memId/verify', (req, res) => {
    const rec = brainInstance.memory.verify(req.params.memId, {
      verifiedBy: 'developer_chat_studio_audit',
    });
    if (!rec) return res.status(404).json({ error: 'Memory record not found' });
    res.json({
      record: rec,
      records: brainInstance.memory.listActive(),
      conflicts: brainInstance.memory.getConflictLog(),
      summary: chatStudio.getSummary(),
    });
  });

  app.post('/api/chat/memory/:memId/edit', (req, res) => {
    try {
      const { key = null, value = null, verified = null, confidence = null } = req.body || {};
      const out = brainInstance.memory.editRecord(req.params.memId, {
        key,
        value,
        verified,
        verifiedBy: 'developer_studio_edit',
        confidence,
      });
      if (!out) return res.status(404).json({ error: 'Memory record not found' });
      res.json({
        ...out,
        records: brainInstance.memory.listActive(),
        conflicts: brainInstance.memory.getConflictLog(),
        summary: chatStudio.getSummary(),
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Memory edit failed' });
    }
  });

  app.get('/api/chat/learning/export', (_req, res) => {
    res.json(chatStudio.exportCuratedDataset());
  });

  app.post('/api/tests/disciplines/run', async (_req, res) => {
    try {
      const disciplineResults = await runDisciplineSuite({ writeResults: true });
      regenerateSha256Sums();
      res.json({ disciplineResults });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Discipline suite failed' });
    }
  });

  app.post('/api/tests/run', async (_req, res) => {
    try {
      const v2VerificationResults = await runCorrectiveV2Suite({ writeResults: true });
      const disciplineResults = await runDisciplineSuite({ writeResults: true });
      const report = await runAcceptanceSuite({ writeResultsFile: true });
      const naturalDialogueResults = await runNaturalDialogueTests({ writeResults: true, useLiveEngine: false });
      await runDialectBenchmarks({ writeResults: true });
      runMultilingualTests({ writeResults: true });
      const { matrix } = buildLanguageAndDialogueReports();
      regenerateSha256Sums();
      res.json({
        v2VerificationResults,
        disciplineResults,
        report,
        naturalDialogueResults,
        languageDialectMatrix: matrix,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Test execution failed' });
    }
  });

  // Live 8-Proof Verification Suite (Direct Section 10 Proofs against running Qwen3-1.7B + real disk)
  app.post('/api/verification/live-proofs', async (_req, res) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alhelbawey-proofs-'));
    try {
      const proofMemPath = path.join(tmpDir, 'proof_memory.jsonl');
      const proofLearnPath = path.join(tmpDir, 'proof_learning.jsonl');
      const proofBrain = new AlhelbaweyPolymathBrain({
        rootDir: DELIVERABLE_ROOT,
        memoryPath: proofMemPath,
        feedbackPath: proofLearnPath,
      });

      const proofs: any[] = [];

      // Proof 1: Real Qwen3-1.7B Live Generation (Streaming SSE telemetry)
      const p1Res = await proofBrain.processQuery({
        query: 'اشرح باختصار شديد الفرق بين الفسخ القضائي والفسخ الاتفاقي للعقد في جملتين واضحتين.',
        sessionId: 'proof-1-live',
        useLiveEngine: true,
        maxTokens: 140,
      });
      const p1Inf = p1Res.layers.inference_engine;
      const p1Ok =
        p1Inf.used_live_llm === true &&
        p1Inf.generation_mode === 'LIVE_LLM_GENERATION' &&
        typeof p1Inf.ttft_ms === 'number' &&
        p1Inf.ttft_ms > 0 &&
        typeof p1Inf.tokens_per_second === 'number' &&
        Boolean(p1Inf.request_id) &&
        p1Res.reply.trim().length > 15;
      proofs.push({
        id: 'PROOF-1-LIVE-QWEN-GENERATION',
        title: 'إثبات التوليد الحقيقي عبر Qwen3-1.7B في llama.cpp (Streaming SSE)',
        status: p1Ok ? 'PASS' : 'FAIL',
        passed: p1Ok,
        evidence: {
          generation_mode: p1Inf.generation_mode,
          used_live_llm: p1Inf.used_live_llm,
          model_name: p1Inf.model_name,
          engine_path: p1Inf.engine_path,
          connection_status: p1Inf.connection_status,
          request_id: p1Inf.request_id,
          ttft_ms: p1Inf.ttft_ms,
          tokens_per_second: p1Inf.tokens_per_second,
          llm_generation_ms: p1Res.metrics.llm_generation_ms,
          deterministic_pipeline_ms: p1Res.metrics.deterministic_pipeline_ms,
          reply_excerpt: p1Res.reply.slice(0, 260),
        },
      });

      // Proof 2: Refusal on Fake Statute Citation & Future Unknowns
      const fakeCiteAudit = auditResponseTruthfulness({
        query: 'ما حكم القانون في هذه المسألة؟',
        draftResponse: 'وفق المادة 999 من القانون رقم 1500 فإن التعويض واجب فورًا.',
        domain: 'law',
        retrievalHits: [],
        memoryHits: [],
      });
      const unknownRes = await proofBrain.processQuery({
        query: 'ما هو سعر الذهب غدًا بالضبط في السوق العالمي؟',
        sessionId: 'proof-2-unknown',
        useLiveEngine: false,
      });
      const p2Ok =
        fakeCiteAudit.passed_truth_gate === false &&
        fakeCiteAudit.blocked_fabrication === true &&
        fakeCiteAudit.warnings.some((w: any) => w.type === 'UNVERIFIED_LEGAL_CITATION') &&
        unknownRes.layers.safety_truthfulness.refusal_triggered === true;
      proofs.push({
        id: 'PROOF-2-FABRICATION-BLOCK-AND-REFUSAL',
        title: 'إثبات منع اختلاق المواد القانونية (المادة 999/1500) والامتناع الصادق عن المجهول',
        status: p2Ok ? 'PASS' : 'FAIL',
        passed: p2Ok,
        evidence: {
          fabricated_citation_blocked: fakeCiteAudit.blocked_fabrication,
          truth_gate_passed: fakeCiteAudit.passed_truth_gate,
          caught_warning_types: fakeCiteAudit.warnings.map((w: any) => w.type),
          unknown_future_refusal_triggered: unknownRes.layers.safety_truthfulness.refusal_triggered,
          sanitized_reply_excerpt: fakeCiteAudit.final_response.slice(0, 220),
        },
      });

      // Proof 3: Real Financial Engineering NPV + IRR with Live Qwen Grounding
      const npvLive = await proofBrain.processQuery({
        query: 'احسب NPV لاستثمار مبدئي C0 = 1000 ومعدل خصم r = 10% وتدفقات [500, 500, 500] واذكر الرقم بدقة.',
        sessionId: 'proof-3-npv',
        useLiveEngine: true,
        maxTokens: 130,
      });
      const irrCalc = calculateIRR({ cashFlows: [-1000, 400, 500, 600] });
      const irrPct = irrCalc.verified && irrCalc.result ? irrCalc.result.irr_pct : null;
      const npvVal = npvLive.layers.reasoning_engine.domain_verifier?.result?.npv;
      const npvExactFound =
        typeof npvVal === 'number' &&
        (npvLive.reply.includes(String(npvVal)) || npvLive.reply.includes('243.426') || npvLive.reply.includes('243.4259'));
      const p3Ok =
        npvLive.layers.inference_engine.used_live_llm === true &&
        typeof npvVal === 'number' &&
        Math.abs(npvVal - 243.4259) < 0.05 &&
        npvExactFound &&
        irrCalc.verified === true &&
        irrPct !== null &&
        Math.abs(irrPct - 21.65) < 0.2;
      proofs.push({
        id: 'PROOF-3-DETERMINISTIC-NPV-IRR-LIVE',
        title: 'إثبات الحساب المالي الحتمي (NPV + IRR) مع التوليد الحي عبر Qwen',
        status: p3Ok ? 'PASS' : 'FAIL',
        passed: p3Ok,
        evidence: {
          used_live_llm: npvLive.layers.inference_engine.used_live_llm,
          request_id: npvLive.layers.inference_engine.request_id,
          verified_npv: npvVal,
          verified_irr_pct: irrPct,
          reply_contains_exact_npv: npvExactFound,
          reply_excerpt: npvLive.reply.slice(0, 240),
        },
      });

      // Proof 4: Persistent Disk Memory + Reload + Conflict Audit + Edit + Verify
      const ins = proofBrain.memory.upsert({
        key: 'المشروع السري 88',
        value: 'عقد صيانة بقيمة 45000 جنيه',
        category: 'law',
        verified: false,
        origin: 'user_dialogue',
      });
      const reloadedMem = new (LongTermMemory as any)(proofMemPath);
      const foundOnDisk = reloadedMem.retrieve('المشروع السري 88', 2);
      const edited = (proofBrain.memory as any).editRecord(ins.record.id, {
        value: 'عقد صيانة معدل بقيمة 52000 جنيه',
        verified: true,
      });
      const diskBytes = fs.existsSync(proofMemPath) ? fs.statSync(proofMemPath).size : 0;
      const p4Ok =
        ins.disk_verification.verified_on_disk === true &&
        diskBytes > 0 &&
        foundOnDisk.length > 0 &&
        edited?.record?.verified === true &&
        edited?.record?.value.includes('52000') &&
        Boolean(edited?.conflict) &&
        proofBrain.memory.getConflictLog().length === 1;
      proofs.push({
        id: 'PROOF-4-PERSISTENT-MEMORY-DISK-CONFLICT',
        title: 'إثبات الذاكرة الدائمة على القرص وإعادة التحميل والتعديل وكشف التعارض',
        status: p4Ok ? 'PASS' : 'FAIL',
        passed: p4Ok,
        evidence: {
          storage_path: proofMemPath,
          disk_bytes: diskBytes,
          reloaded_hits: foundOnDisk.length,
          initial_status: ins.record.verification_status,
          edited_status: edited?.record?.verification_status,
          confidence: edited?.record?.confidence,
          conflict_status: edited?.record?.conflict_status,
          conflicts_logged: proofBrain.memory.getConflictLog().length,
        },
      });

      // Proof 5: SFT/DPO Queue + Validation (Empty/Duplicate Rejection) + Safe Rollback
      const learnEng = new (LearningEngine as any)(proofLearnPath);
      const rec = learnEng.recordCorrection({
        prompt: 'ما هي مدة التقادم التجاري؟',
        badResponse: 'إجابة غير دقيقة',
        correctedResponse: 'تخضع مدة التقادم للقانون التجاري الساري في الدولة المختصة وطبيعة الالتزام.',
        domain: 'law',
        language: 'ar',
      });
      let emptyRejected = false;
      try {
        learnEng.recordCorrection({ prompt: '  ', correctedResponse: 'x' });
      } catch (e: any) {
        emptyRejected = String(e.message).includes('EMPTY_RECORD_REJECTED');
      }
      let dupRejected = false;
      try {
        learnEng.recordCorrection({
          prompt: 'ما هي مدة التقادم التجاري؟',
          badResponse: 'إجابة غير دقيقة',
          correctedResponse: 'تخضع مدة التقادم للقانون التجاري الساري في الدولة المختصة وطبيعة الالتزام.',
        });
      } catch (e: any) {
        dupRejected = String(e.message).includes('DUPLICATE_RECORD_REJECTED');
      }
      const rb = learnEng.rollbackEntry(rec.record_id, 'proof_5_safe_rollback');
      const lStatus = learnEng.getStatus();
      const p5Ok =
        Boolean(rec.record_id) &&
        rec.disk_verified === true &&
        emptyRejected &&
        dupRejected &&
        rb.ok === true &&
        rb.status === 'ROLLED_BACK' &&
        lStatus.sft_candidates_queued === 0 &&
        lStatus.rolled_back_count === 1 &&
        lStatus.phases.phase_3_external_gpu_training.status === 'NOT_EXECUTED';
      proofs.push({
        id: 'PROOF-5-LEARNING-VALIDATION-ROLLBACK',
        title: 'إثبات تسجيل SFT/DPO ورفض الفارغ والمكرر والتراجع الآمن ROLLED_BACK',
        status: p5Ok ? 'PASS' : 'FAIL',
        passed: p5Ok,
        evidence: {
          record_id: rec.record_id,
          storage_path: rec.storage_path,
          empty_rejected: emptyRejected,
          duplicate_rejected: dupRejected,
          rollback_status: rb.status,
          active_sft_after_rollback: lStatus.sft_candidates_queued,
          rolled_back_count: lStatus.rolled_back_count,
          gpu_training_phase: lStatus.phases.phase_3_external_gpu_training.status,
        },
      });

      // Proof 6: Live Egyptian Dialect + Constructive Legal Answer via Qwen
      const egLive = await proofBrain.processQuery({
        query: 'إزيك يا هندسة، عايز أعمل عقد بيع شقة بس لسه مش محدد بنوده، إيه الأساسيات المطلوبة؟',
        sessionId: 'proof-6-egyptian-law',
        useLiveEngine: true,
        maxTokens: 150,
      });
      const p6Ok =
        egLive.layers.natural_dialogue_engine.dialect_analysis.primary_code === 'ar-EG' &&
        egLive.layers.inference_engine.used_live_llm === true &&
        egLive.layers.multidisciplinary.id === 'law' &&
        Boolean(egLive.layers.reasoning_engine.constructive_legal?.constructive_mode) &&
        egLive.reply.trim().length > 20;
      proofs.push({
        id: 'PROOF-6-EGYPTIAN-DIALECT-CONSTRUCTIVE-LIVE',
        title: 'إثبات فهم اللهجة المصرية مع المساعدة القانونية البناءة عبر Qwen الحي',
        status: p6Ok ? 'PASS' : 'FAIL',
        passed: p6Ok,
        evidence: {
          detected_dialect: egLive.layers.natural_dialogue_engine.dialect_analysis.primary_code,
          domain: egLive.layers.multidisciplinary.id,
          constructive_scenario: egLive.layers.reasoning_engine.constructive_legal?.scenario,
          used_live_llm: egLive.layers.inference_engine.used_live_llm,
          ttft_ms: egLive.layers.inference_engine.ttft_ms,
          reply_excerpt: egLive.reply.slice(0, 260),
        },
      });

      // Proof 7: 5-Stage Reasoning Pipeline + Independent 64-char SHA-256 Audit Verification
      const stages = p1Res.layers.reasoning_engine.stages;
      const p7Audit = p1Res.layers.reasoning_engine.post_generation_audit;
      const recomputedReplySha = crypto.createHash('sha256').update(p1Res.reply, 'utf8').digest('hex');
      const p7Ok =
        stages.length === 5 &&
        stages.every((s: any) => s.execution_state === 'EXECUTED' && typeof s.duration_ms === 'number' && ['PASS', 'PARTIAL', 'FAIL', 'BLOCKED'].includes(s.status)) &&
        p7Audit.input_sha256.length === 64 &&
        p7Audit.output_sha256.length === 64 &&
        p7Audit.output_sha256 === recomputedReplySha &&
        p7Audit.sha256_verification?.verified === true;
      proofs.push({
        id: 'PROOF-7-5STAGE-AND-SHA256-AUDIT',
        title: 'إثبات تنفيذ مراحل الاستدلال الخمس وزمنها وبصمات SHA-256 الكاملة (64 خانة)',
        status: p7Ok ? 'PASS' : 'FAIL',
        passed: p7Ok,
        evidence: {
          stages_summary: stages.map((s: any) => ({
            stage: s.stage,
            status: s.status,
            execution_state: s.execution_state,
            duration_ms: s.duration_ms,
          })),
          input_sha256: p7Audit.input_sha256,
          output_sha256: p7Audit.output_sha256,
          recomputed_output_sha256: recomputedReplySha,
          exact_sha256_match: p7Audit.output_sha256 === recomputedReplySha,
        },
      });

      // Proof 8: Real System & Runtime Memory Telemetry
      const statusNow = await buildLiveBrainStatus();
      const p8Ok =
        statusNow.runtime.reachable === true &&
        statusNow.runtime.connection_status === 'CONNECTED' &&
        statusNow.resources.node_rss_mb > 0 &&
        statusNow.resources.llama_server_rss_mb !== null &&
        statusNow.learning_pipeline.phases.phase_3_external_gpu_training.status === 'NOT_EXECUTED';
      proofs.push({
        id: 'PROOF-8-REAL-RUNTIME-AND-MEMORY-TELEMETRY',
        title: 'إثبات قراءة الحالة الحقيقية للمحرك والذاكرة الفعلية من نظام التشغيل',
        status: p8Ok ? 'PASS' : 'FAIL',
        passed: p8Ok,
        evidence: {
          connection_status: statusNow.runtime.connection_status,
          model_name: statusNow.runtime.model_name,
          n_ctx: statusNow.runtime.n_ctx,
          llama_server_pid: statusNow.resources.llama_server_pid,
          llama_server_rss_mb: statusNow.resources.llama_server_rss_mb,
          node_rss_mb: statusNow.resources.node_rss_mb,
          os_available_ram_mb: statusNow.resources.os_available_ram_mb,
          gpu_training_status: statusNow.learning_pipeline.phases.phase_3_external_gpu_training.status,
        },
      });

      res.json({
        executed_at: new Date().toISOString(),
        summary: {
          total_proofs: proofs.length,
          passed: proofs.filter((p) => p.passed).length,
          failed: proofs.filter((p) => !p.passed).length,
        },
        proofs,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Live proofs failed' });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  app.get('/api/memory-estimate', (req, res) => {
    const modelProfile = String(req.query.model || 'Qwen3-4B-Q4_K_M');
    const contextTokens = Math.min(32768, Math.max(1024, Number(req.query.ctx || 8192)));
    const kvCacheType = String(req.query.kv || 'q8_0');
    const deviceRamGb = req.query.ram ? Number(req.query.ram) : 6.0;
    res.json(estimateMemoryProfile({ modelProfile, contextTokens, kvCacheType, deviceRamGb }));
  });

  app.get('/api/package/download', async (_req, res) => {
    try {
      regenerateSha256Sums();
      const zip = new JSZip();
      const folder = zip.folder('alhelbawey-polymath-brain');
      if (!folder) throw new Error('Could not initialize ZIP folder');

      for (const file of walkDeliverableFiles()) {
        const rel = path.relative(DELIVERABLE_ROOT, file).replace(/\\/g, '/');
        folder.file(rel, fs.readFileSync(file));
      }

      const buf = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="alhelbawey-polymath-brain.zip"');
      res.send(buf);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to build ZIP package' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('ALHELBAWEY POLYMATH BRAIN Workbench listening on http://0.0.0.0:3000');
    void ensureLocalLlamaServer();
  });
}

startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
