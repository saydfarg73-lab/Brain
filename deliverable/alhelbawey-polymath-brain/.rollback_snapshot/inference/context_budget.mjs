/**
 * Layer 10A: Context Budget & ARM64 KV-Cache Memory Estimator
 * Designed for 8192-token target context on Android 11 ARM64 + scaling analysis.
 */

export function estimateTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  // Arabic script averages ~1.8-2.3 chars/token in Qwen3 BPE; Latin ~3.5-4 chars/token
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

export function estimateMemoryProfile(modelProfile = 'Qwen3-4B-Q4_K_M', ctx = 8192) {
  const specs = {
    'Qwen3-1.7B-Q4_K_M': { weightsGb: 1.15, layers: 28, kvHeads: 8, headDim: 128 },
    'Qwen3-4B-Q4_K_M': { weightsGb: 2.50, layers: 36, kvHeads: 8, headDim: 128 },
    'Qwen3-8B-Q4_K_M': { weightsGb: 5.03, layers: 36, kvHeads: 8, headDim: 128 },
  };
  const s = specs[modelProfile] || specs['Qwen3-4B-Q4_K_M'];
  const kvFp16Bytes = 2 * s.layers * s.kvHeads * s.headDim * ctx * 2;
  const kvQ8Bytes = Math.round(kvFp16Bytes * 0.53);
  const computeAndNodeGb = 0.55;

  return {
    model: modelProfile,
    context_tokens: ctx,
    weights_gb: s.weightsGb,
    kv_cache_fp16_mb: Math.round(kvFp16Bytes / (1024 * 1024)),
    kv_cache_q8_0_mb: Math.round(kvQ8Bytes / (1024 * 1024)),
    estimated_total_ram_gb_with_q8_kv: Number(
      (s.weightsGb + kvQ8Bytes / (1024 ** 3) + computeAndNodeGb).toFixed(2)
    ),
    android_11_arm64_safe: s.weightsGb + kvQ8Bytes / (1024 ** 3) + computeAndNodeGb <= 4.5,
  };
}
