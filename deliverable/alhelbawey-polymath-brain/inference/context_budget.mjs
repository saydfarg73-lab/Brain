/**
 * Layer 10A: Context Budget & Hardware-Parameterized KV-Cache Memory Estimator (v2.1)
 * - NEVER hardcodes a single model/device profile when another model, quantization, or RAM size is requested.
 * - Rejects unknown models unless explicit architecture/weight parameters are supplied.
 */

export const KNOWN_MODEL_SPECS = Object.freeze({
  'Qwen3-1.7B-Q4_K_M': { weightsGb: 1.15, weightsBytes: 1234803097, layers: 28, kvHeads: 8, headDim: 128, quant: 'Q4_K_M' },
  'Qwen3-1.7B-Q8_0': { weightsGb: 1.71, weightsBytes: 1834426016, layers: 28, kvHeads: 8, headDim: 128, quant: 'Q8_0' },
  'Qwen3-4B-Q4_K_M': { weightsGb: 2.33, weightsBytes: 2497280256, layers: 36, kvHeads: 8, headDim: 128, quant: 'Q4_K_M' },
  'Qwen3-4B-Q5_K_M': { weightsGb: 2.69, weightsBytes: 2889513184, layers: 36, kvHeads: 8, headDim: 128, quant: 'Q5_K_M' },
  'Qwen3-8B-Q4_K_M': { weightsGb: 4.68, weightsBytes: 5027783488, layers: 36, kvHeads: 8, headDim: 128, quant: 'Q4_K_M' },
});

export function estimateTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  const arabicChars = (s.match(/[\u0600-\u06FF]/g) || []).length;
  const otherChars = s.length - arabicChars;
  return Math.ceil(arabicChars / 2.0 + otherChars / 3.6);
}

export function allocateContextBudget({
  maxContextTokens = 8192,
  systemPrompt = '',
  memoryText = '',
  ragText = '',
  historyTurns = [],
  userQuery = '',
  reservedOutputTokens = 1536,
}) {
  const sysTok = estimateTokens(systemPrompt);
  const memTok = estimateTokens(memoryText);
  const ragTok = estimateTokens(ragText);
  const queryTok = estimateTokens(userQuery);
  const histTok = historyTurns.reduce((sum, t) => sum + estimateTokens(t.content), 0);

  const totalInput = sysTok + memTok + ragTok + histTok + queryTok;
  const remaining = maxContextTokens - reservedOutputTokens - totalInput;

  return {
    max_context_tokens: maxContextTokens,
    reserved_output_tokens: reservedOutputTokens,
    breakdown: {
      system_prompt: sysTok,
      long_term_memory: memTok,
      knowledge_retrieval_rag: ragTok,
      dialogue_history: histTok,
      user_query: queryTok,
    },
    total_input_tokens: totalInput,
    headroom_tokens: remaining,
    fits_within_budget: remaining >= 0,
  };
}

/**
 * Parameterized memory profile calculator.
 * Accepts either `(modelName, ctx)` or an options object with hardware/model parameters.
 * @param {string | { modelProfile?: string; contextTokens?: number; ctx?: number; kvCacheType?: string; deviceRamGb?: number; weightsBytes?: number; weightsGb?: number; layers?: number; kvHeads?: number; headDim?: number; runtimeOverheadGb?: number }} [modelOrOpts]
 * @param {number} [ctxArg]
 */
export function estimateMemoryProfile(modelOrOpts = 'Qwen3-4B-Q4_K_M', ctxArg = 8192) {
  const opts =
    typeof modelOrOpts === 'string'
      ? { modelProfile: modelOrOpts, contextTokens: ctxArg }
      : { ...(modelOrOpts || {}) };

  const modelProfile = opts.modelProfile || 'Qwen3-4B-Q4_K_M';
  const ctx = Number(opts.contextTokens ?? opts.ctx ?? 8192);
  const kvCacheType = String(opts.kvCacheType || 'q8_0').toLowerCase();
  const deviceRamGb = opts.deviceRamGb !== undefined ? Number(opts.deviceRamGb) : 6.0;
  const runtimeOverheadGb = opts.runtimeOverheadGb !== undefined ? Number(opts.runtimeOverheadGb) : 0.55;

  if (!Number.isFinite(ctx) || ctx <= 0) {
    return {
      verified: false,
      error: `Invalid context length: ${ctx}`,
      model: modelProfile,
    };
  }
  if (!Number.isFinite(deviceRamGb) || deviceRamGb <= 0) {
    return {
      verified: false,
      error: `Invalid device RAM: ${deviceRamGb} GB`,
      model: modelProfile,
    };
  }

  const known = KNOWN_MODEL_SPECS[modelProfile] || null;
  const weightsGb =
    opts.weightsBytes !== undefined
      ? Number((Number(opts.weightsBytes) / (1024 ** 3)).toFixed(3))
      : opts.weightsGb !== undefined
      ? Number(opts.weightsGb)
      : known?.weightsGb ?? null;

  const layers = opts.layers !== undefined ? Number(opts.layers) : known?.layers ?? null;
  const kvHeads = opts.kvHeads !== undefined ? Number(opts.kvHeads) : known?.kvHeads ?? null;
  const headDim = opts.headDim !== undefined ? Number(opts.headDim) : known?.headDim ?? null;

  if (weightsGb === null || layers === null || kvHeads === null || headDim === null) {
    return {
      verified: false,
      model: modelProfile,
      context_tokens: ctx,
      error: `Unknown model profile "${modelProfile}". Supply weightsGb/weightsBytes, layers, kvHeads, and headDim explicitly instead of falling back to fixed Qwen3-4B defaults.`,
    };
  }

  // KV Cache bytes = 2 (K+V) * layers * kvHeads * headDim * ctx * bytesPerElement
  const kvFp16Bytes = 2 * layers * kvHeads * headDim * ctx * 2;
  const kvMultiplier = kvCacheType === 'fp16' ? 1.0 : kvCacheType === 'q4_0' ? 0.28 : 0.53; // q8_0 default ~0.53x fp16
  const activeKvBytes = Math.round(kvFp16Bytes * kvMultiplier);
  const kvQ8Bytes = Math.round(kvFp16Bytes * 0.53);

  const totalGbActive = Number((weightsGb + activeKvBytes / (1024 ** 3) + runtimeOverheadGb).toFixed(2));
  const totalGbQ8 = Number((weightsGb + kvQ8Bytes / (1024 ** 3) + runtimeOverheadGb).toFixed(2));

  // Leave at least ~25% OS/Android headroom on mobile devices
  const safeRamCeilingGb = Number((deviceRamGb * 0.75).toFixed(2));
  const fitsTargetDevice = totalGbActive <= safeRamCeilingGb;

  return {
    verified: true,
    model: modelProfile,
    known_manifest_spec: Boolean(known),
    context_tokens: ctx,
    kv_cache_type: kvCacheType,
    device_ram_gb: deviceRamGb,
    safe_ram_ceiling_gb: safeRamCeilingGb,
    runtime_overhead_gb: runtimeOverheadGb,
    weights_gb: weightsGb,
    kv_cache_fp16_mb: Math.round(kvFp16Bytes / (1024 * 1024)),
    kv_cache_q8_0_mb: Math.round(kvQ8Bytes / (1024 * 1024)),
    active_kv_cache_mb: Math.round(activeKvBytes / (1024 * 1024)),
    estimated_total_ram_gb: totalGbActive,
    estimated_total_ram_gb_with_q8_kv: totalGbQ8,
    fits_target_device: fitsTargetDevice,
    android_11_arm64_safe: fitsTargetDevice,
  };
}
