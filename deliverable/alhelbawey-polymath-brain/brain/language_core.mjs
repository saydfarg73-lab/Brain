/**
 * Layer 1: Language Core (v2.1 — Detection != Mastery)
 * Separates orthographic search keys from immutable raw user text.
 * Explicitly separates NLU routing capability from GGUF language mastery (UNVERIFIED until live GGUF passes).
 */
import { DialectIntelligence, SUPPORTED_VARIETIES } from './dialect_intelligence.mjs';

const sharedDialectEngine = new DialectIntelligence();

export const LANGUAGE_SUPPORT_MATRIX = Object.fromEntries(
  Object.entries(SUPPORTED_VARIETIES).map(([code, info]) => [
    code,
    {
      label: `${info.name_ar} (${info.name_en})`,
      tier: code === 'ar-MSA' || code === 'ar-EG' || code === 'en' ? 'TIER_A_ROUTING_ONLY' : 'TIER_B_ROUTING_ONLY',
      support_level: 'NLU_ROUTING_ONLY',
      verified_nlu_routing: true,
      verified_gguf_generation: false,
      mastery_certified: false,
      status: 'UNVERIFIED_FOR_GENERATION',
    },
  ])
);

LANGUAGE_SUPPORT_MATRIX.unknown = {
  label: 'Unverified / Untested Language',
  tier: 'UNVERIFIED',
  support_level: 'UNVERIFIED',
  verified_nlu_routing: false,
  verified_gguf_generation: false,
  mastery_certified: false,
  status: 'UNVERIFIED',
};

export function normalizeArabicForSearch(text) {
  return String(text || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveDialectGroup(code) {
  if (!code || !code.startsWith('ar-')) return null;
  if (['ar-SA', 'ar-AE', 'ar-KW', 'ar-QA', 'ar-BH', 'ar-OM', 'ar-GULF'].includes(code)) return 'ar-GULF';
  if (['ar-SY', 'ar-LB', 'ar-JO', 'ar-PS', 'ar-LEV'].includes(code)) return 'ar-LEV';
  if (['ar-MA', 'ar-DZ', 'ar-TN', 'ar-LY', 'ar-MAG'].includes(code)) return 'ar-MAG';
  return code;
}

export function detectLanguageAndDialect(text) {
  const analysis = sharedDialectEngine.analyze(text);
  const code = analysis.primary_code;
  const isArabic = code.startsWith('ar-');
  const support = LANGUAGE_SUPPORT_MATRIX[code] || LANGUAGE_SUPPORT_MATRIX.unknown;

  return {
    language: isArabic ? 'ar' : code,
    dialect: isArabic ? code : null,
    dialect_group: isArabic ? resolveDialectGroup(code) : null,
    script: isArabic ? 'Arabic' : code === 'ber' ? 'Tifinagh / Tamazight-Latin' : code === 'unknown' ? 'Unverified' : 'Non-Arabic',
    code_switching_latin: analysis.code_switching,
    secondary_languages: analysis.secondary_languages,
    confidence: analysis.confidence,
    support,
    detection_is_not_mastery: true,
    matched_markers: analysis.matched_markers,
    orthographic_search_key: analysis.orthographic_search_key,
  };
}
