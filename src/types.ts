export type ActiveTab = 'spec' | 'brain' | 'training' | 'tests' | 'deliverables';

export interface DeliverableFile {
  path: string;
  size_bytes: number;
  sha256: string;
}

export interface ModelSpec {
  id: string;
  role: string;
  name: string;
  hf_repo: string;
  filename: string;
  quantization: string;
  license: string;
  approx_size_human: string;
  native_context: number;
  recommended_mobile_context?: number;
  recommended_server_context?: number;
  kv_cache_mb_at_8192_fp16?: number;
  kv_cache_mb_at_8192_q8_0?: number;
  estimated_total_ram_gb_q8_0: number;
  protected_do_not_delete: boolean;
}

export interface DatasetEntry {
  id: string;
  domain: string;
  source_example: string;
  license: string;
  languages: string[];
  purpose: string;
  target_proportion_pct: number;
}

export interface TestResultRow {
  id: string;
  category: string;
  status: 'PASS' | 'FAIL' | 'PENDING_LOCAL_GGUF_EXECUTION';
  passed: boolean | null;
  latency_ms: number;
  prompt: string;
  checks?: Record<string, boolean>;
  observed: unknown;
}

export interface AcceptanceReport {
  executed_at: string;
  llama_server_reachable: boolean;
  summary: {
    total_cases: number;
    executed_cases: number;
    passed: number;
    failed: number;
    pending_gguf_weights: number;
    cognitive_pass_rate_pct: number;
    total_duration_ms: number;
    node_rss_mb: number;
    node_heap_used_mb: number;
  };
  before_after_training_comparison: {
    status: string;
    baseline_qwen3_1_7b_gguf: string;
    trained_qwen3_4b_lora: string;
  };
  results: TestResultRow[];
}

export interface DisciplineResultRow {
  id: string;
  discipline: string;
  input: string;
  actual_output: string;
  expected_result: string;
  achieved_result: string;
  status: 'PASS' | 'FAIL';
  passed: boolean;
  failure_reason: string | null;
  duration_ms: number;
}

export interface DisciplineResultsReport {
  suite: string;
  executed_at: string;
  summary: {
    total: number;
    passed: number;
    failed: number;
    total_duration_ms: number;
  };
  results: DisciplineResultRow[];
}

export interface LiveProofItem {
  id: string;
  title: string;
  status: 'PASS' | 'FAIL';
  passed: boolean;
  evidence: Record<string, unknown>;
}

export interface LiveProofsReport {
  executed_at: string;
  summary: {
    total_proofs: number;
    passed: number;
    failed: number;
  };
  proofs: LiveProofItem[];
}

export interface LiveBrainStatus {
  checked_at: string;
  runtime: {
    connection_status: string;
    reachable: boolean;
    generation_mode_default: string;
    model_name: string | null;
    model_path: string | null;
    model_size_bytes: number | null;
    engine_path: string;
    server_url: string;
    n_ctx: number | null;
    n_params: number | null;
    build_info: string | null;
  };
  resources: {
    os_total_ram_mb: number;
    os_available_ram_mb: number;
    node_pid: number;
    node_rss_mb: number;
    node_heap_used_mb: number;
    llama_server_pid: number | null;
    llama_server_rss_mb: number | null;
  };
  memory_store: {
    active_count: number;
    verified_count: number;
    unverified_count: number;
    conflicts_count: number;
    disk_verification?: { verified_on_disk: boolean; storage_path: string | null; bytes: number };
  };
  learning_pipeline: LearningPipelineStatus;
  chat_studio: ChatStudioSummary;
}

export interface LearningPipelineStatus {
  sft_candidates_queued: number;
  dpo_pairs_queued: number;
  rolled_back_count?: number;
  total_entries_logged?: number;
  storage_path?: string | null;
  weights_retrained: boolean;
  requires_external_gpu: boolean;
  before_after_comparison_status?: string;
  phases?: {
    phase_1_collection: { status: string; active_records: number; rolled_back_records: number; storage_path: string | null };
    phase_2_curation_and_dedup: { status: string; sft_candidates: number; dpo_pairs: number; duplicate_gate: string };
    phase_3_external_gpu_training: { status: string; reason: string; weights_modified: boolean };
    phase_4_export: { status: string; formats: string[] };
  };
}

export interface DialectMatrixRow {
  code: string;
  name_ar: string;
  comprehension_nlu_pct: number;
  comprehension_score_20: number;
  dialogue_continuity_15: number;
  dialect_and_idioms_15: number;
  tone_adaptation_10: number;
  unknown_admission_5: number;
  nlu_subtotal_65: number;
  generation_naturalness_20: number | null;
  answer_accuracy_15: number | null;
  total_certified_score_100: number | null;
  mastery_certified?: boolean;
  independent_axes?: Record<string, { score_pct: number | null; status: string }>;
  translation_status: string;
  certification_status: string;
}

export interface GlobalLanguageMatrixRow {
  code: string;
  name: string;
  detection_passed: boolean;
  nlu_subtotal_65: number;
  generation_naturalness_20: number | null;
  answer_accuracy_15: number | null;
  total_certified_score_100: number | null;
  mastery_certified?: boolean;
  independent_axes?: Record<string, { score_pct: number | null; status: string }>;
  certification_status: string;
}

export interface LanguageDialectMatrix {
  generated_at: string;
  rubric_total_points: number;
  llama_server_reachable: boolean;
  arabic_varieties_21: DialectMatrixRow[];
  global_languages_12: GlobalLanguageMatrixRow[];
}

export interface V2VerificationReport {
  summary: {
    executed_at: string;
    total: number;
    passed: number;
    failed: number;
  };
  results: Array<{
    id: string;
    name: string;
    status: 'PASS' | 'FAIL';
    passed: boolean;
    score?: string;
    details: Record<string, unknown>;
  }>;
}

export interface DefectsRegister {
  register_version: string;
  project: string;
  updated_at: string;
  summary: {
    fixed_and_verified_count: number;
    unresolved_or_blocked_count: number;
    v2_corrective_suite_score: string;
    acceptance_cognitive_score: string;
    natural_dialogue_score: string;
  };
  fixed_defects: Array<{
    id: string;
    section: string;
    file: string;
    defect_before: string;
    fix_implemented: string;
    verification_test: string;
  }>;
  unresolved_or_blocked_defects: Array<{
    id: string;
    category: string;
    status: string;
    reason: string;
    impact: string;
    how_to_resolve: string;
  }>;
}

export interface NaturalDialogueReport {
  executed_at: string;
  llama_server_reachable: boolean;
  summary: {
    total_scenarios: number;
    passed: number;
    failed: number;
    note: string;
  };
  evaluations: Array<{
    id: string;
    type: string;
    turns_count: number;
    passed: boolean;
    checks: Record<string, boolean>;
    duration_ms: number;
  }>;
  transcripts: Array<{
    id: string;
    description: string;
    live_llm_used: boolean;
    turns: Array<{
      turn: number;
      user: string;
      assistant: string;
      intent: string;
      dialect: string;
      active_topic: string | null;
      listening_mode: boolean;
      resolved_slots: Record<string, string>;
    }>;
  }>;
}

export interface OverviewPayload {
  modelManifest: {
    target_runtime: Record<string, string | number>;
    models: ModelSpec[];
    lora_adapters: Array<{
      id: string;
      base_model: string;
      format: string;
      rank: number;
      alpha: number;
      training_status: string;
      note: string;
    }>;
  };
  datasetManifest: {
    curation_policy: string;
    split_ratios: { train: number; validation: number; test: number };
    datasets: DatasetEntry[];
  };
  loraSpec: {
    adapter_id: string;
    target_base_model: string;
    compatible_gguf: string;
    status: string;
    honesty_declaration: string;
  };
  testResults: AcceptanceReport | null;
  v2VerificationResults: V2VerificationReport | null;
  disciplineResults?: DisciplineResultsReport | null;
  defectsRegister: DefectsRegister | null;
  languageDialectMatrix: LanguageDialectMatrix | null;
  naturalDialogueResults: NaturalDialogueReport | null;
  files: DeliverableFile[];
  memoryCount: number;
  memoryConflictsCount?: number;
  learningStatus: LearningPipelineStatus;
  chatStudioSummary?: ChatStudioSummary;
  runtimeStatus?: LiveBrainStatus;
}

export interface ChatStudioSummary {
  sessions_count: number;
  total_turns: number;
  memory_active_count: number;
  memory_unverified_count: number;
  memory_conflicts_count: number;
  learning_status: LearningPipelineStatus;
}

export interface ChatTurnFeedback {
  status: 'approved' | 'corrected' | 'rolled_back';
  recorded_at: string;
  rolled_back_at?: string;
  learning_id: string;
  record_id?: string;
  storage_path?: string | null;
  disk_verified?: boolean;
  applied_to_weights: boolean;
  corrected_reply?: string;
  rejected_reply?: string;
  note: string;
}

export interface ChatTurn {
  id: string;
  turn_index: number;
  timestamp: string;
  user_message: string;
  assistant_reply: string;
  detected_dialect: string;
  variety_name_ar: string;
  intent: string;
  domain: string;
  domain_label: string;
  epistemic_status: string;
  used_live_llm: boolean;
  generation_mode?: string;
  model_name?: string | null;
  request_id?: string | null;
  ttft_ms?: number | null;
  tokens_per_second?: number | null;
  llm_generation_ms?: number;
  deterministic_pipeline_ms?: number;
  latency_ms: number;
  feedback: ChatTurnFeedback | null;
  brain_trace: BrainQueryResult;
}

export interface ChatSessionListItem {
  id: string;
  title: string;
  focus_domain: string;
  target_dialect: string;
  created_at: string;
  updated_at: string;
  turns_count: number;
  approved_count: number;
  corrected_count: number;
  last_preview: string;
}

export interface ChatSessionFull {
  id: string;
  title: string;
  focus_domain: string;
  target_dialect: string;
  created_at: string;
  updated_at: string;
  turns: ChatTurn[];
}

export interface ChatMemoryRecord {
  id: string;
  key: string;
  value: string;
  category: string;
  origin: string;
  source: string;
  verified: boolean;
  verification_status: string;
  verified_by: string | null;
  confidence?: number;
  conflict_status?: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMemoryConflict {
  conflict_id: string;
  key: string;
  previous_value: string;
  new_value: string;
  detected_at: string;
  resolution: string;
}

export interface LearningExportPayload {
  generated_at: string;
  weights_retrained: boolean;
  requires_external_gpu: boolean;
  storage_path?: string | null;
  sft_candidates_count: number;
  dpo_pairs_count: number;
  rolled_back_count?: number;
  all_entries?: Array<{
    id: string;
    record_id: string;
    status: string;
    record_type: string;
    domain: string;
    language: string;
    prompt: string;
    chosen: string;
    rejected: string | null;
    storage_path?: string | null;
  }>;
  learning_status?: LearningPipelineStatus;
  dpo_pairs: Array<{
    id: string;
    domain: string;
    language: string;
    prompt: string;
    chosen: string;
    rejected: string;
    applied_to_weights: boolean;
  }>;
  sft_candidates: Array<{
    id: string;
    prompt: string;
    response: string;
    domain: string;
    language: string;
  }>;
  split_preview: Record<string, unknown>;
  sft_jsonl: string;
  dpo_jsonl: string;
}

export interface BrainQueryResult {
  reply: string;
  epistemic_summary: {
    primary_status: string;
    citations: Array<{ id: string; title: string; source: string }>;
  };
  layers: {
    language_core: {
      language: string;
      dialect: string | null;
      confidence: number;
      matched_markers: string[];
      support: { label: string; tier: string; verified_eval: boolean };
    };
    natural_dialogue_engine?: {
      intent: string;
      tone: { style: string; register: string; allow_solutions: boolean };
      listening_mode: boolean;
      dialect_analysis: {
        primary_code: string;
        variety_info: { name_ar: string; name_en: string; region: string };
        code_switching: boolean;
        idioms_detected: Array<{ meaning_msa: string; region: string }>;
        opaque_slang: { is_opaque: boolean; token: string | null };
        confidence: number;
      };
      context_snapshot: {
        turn_index: number;
        active_topic: string | null;
        topic_stack: string[];
        topic_transition: { transitioned: boolean; from: string | null; to: string | null; returned_to_prior: boolean };
        resolved_slots: Record<string, string>;
      };
      quality_control: { passed: boolean; issues: string[] } | null;
    };
    dialogue_intelligence: {
      intent: string;
      resolved_slots: Record<string, string>;
      non_redundant_clarifications: string[];
    };
    multidisciplinary: {
      id: string;
      label: string;
      system_directive: string;
    };
    reasoning_engine: {
      pipeline_version?: string;
      execution_order?: number[];
      is_multi_step: boolean;
      is_comparison: boolean;
      deterministic_math: {
        detected: boolean;
        verified?: boolean;
        expression?: string;
        result?: number | string | number[] | null;
        error?: string;
        steps?: string[];
      };
      domain_verifier?: {
        verified: boolean;
        domain?: string;
        metric?: string;
        error?: string;
        detail?: string;
        summary?: string;
        unverified_gaps?: string[];
        triage_only?: boolean;
        diagnostic_verified?: boolean;
        red_flag_detected?: boolean;
      };
      constructive_legal?: {
        constructive_mode: boolean;
        scenario: string;
        scenario_label: string;
      } | null;
      post_generation_audit?: {
        audit_passed: boolean;
        outcome_status?: string;
        violations: Array<{ type: string; detail: string }>;
        final_length: number;
        input_sha256?: string;
        output_sha256?: string;
        final_sha256_prefix: string;
        sha256_verification?: {
          verified: boolean;
          algorithm: string;
          recomputed_output_matches: boolean;
        };
        modified_by_audit: boolean;
      };
      steps: Array<{
        step: number;
        status?: string;
        execution_state?: string;
        executed?: boolean;
        duration_ms?: number;
        action: string;
        detail: string;
        epistemic: string;
      }>;
    };
    long_term_memory: {
      write_event: unknown;
      retrieved_count: number;
      hits: Array<{ id: string; key: string; value: string; verified: boolean; verification_status?: string; confidence?: number }>;
    };
    knowledge_retrieval: {
      hits_count: number;
      hits: Array<{
        id: string;
        title: string;
        source: string;
        record_type?: string;
        jurisdiction?: string;
        integrity_status?: string;
        score: number;
      }>;
    };
    safety_truthfulness: {
      passed_truth_gate: boolean;
      blocked_fabrication?: boolean;
      refusal_triggered: boolean;
      warnings: Array<{ type: string; detail: string }>;
    };
    model_manager: {
      active_model: string;
      canary_model: string;
    };
    inference_engine: {
      used_live_llm: boolean;
      generation_mode?: string;
      status: string;
      connection_status?: string;
      model_name?: string | null;
      engine_path?: string;
      server_url?: string;
      request_id?: string | null;
      ttft_ms?: number | null;
      tokens_per_second?: number | null;
      generation_duration_ms?: number;
      prompt_tokens?: number | null;
      completion_tokens?: number | null;
      reason?: string;
      context_budget: {
        max_context_tokens: number;
        total_input_tokens: number;
        headroom_tokens: number;
        fits_within_budget: boolean;
      };
    };
  };
  metrics: {
    latency_ms: number;
    deterministic_pipeline_ms?: number;
    llm_generation_ms?: number;
    generation_mode?: string;
  };
}
