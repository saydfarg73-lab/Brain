/**
 * Layer 1: Language Core (v2 — Non-Destructive Normalization)
 * Separates orthographic search keys from immutable raw user text.
 * Delegates dialect classification cleanly to DialectIntelligence.
 */
import { DialectIntelligence, SUPPORTED_VARIETIES } from './dialect_intelligence.mjs';

const sharedDialectEngine = new DialectIntelligence();

export const LANGUAGE_SUPPORT_MATRIX = Object.fromEntries(
  Object.entries(SUPPORTED_VARIETIES).map(([code, info]) => [
    code,
    {
      label: `${info.name_ar} (${info.name_en})`,
      tier: code === 'ar-MSA' || code === 'ar-EG' || code === 'en' ? 'TIER_A_PRIMARY' : 'TIER_B_MULTILINGUAL',
      verified_nlu: true,
      verified_gguf_generation: false,
    },
  ])
);

LANGUAGE_SUPPORT_MATRIX.unknown = {
  label: 'Unverified / Untested Language',
  tier: 'UNVERIFIED',
  verified_nlu: false,
  verified_gguf_generation: false,
};

/**
 * Safe search-index normalization ONLY:
 * Strips diacritics/tatweel and unifies alef forms without mutating word boundaries or replacing semantic words.
 */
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

  return {
    language: isArabic ? 'ar' : code,
    dialect: isArabic ? code : null,
    dialect_group: isArabic ? resolveDialectGroup(code) : null,
    script: isArabic ? 'Arabic' : code === 'unknown' ? 'Other' : 'Non-Arabic',
    code_switching_latin: analysis.code_switching,
    confidence: analysis.confidence,
    support: LANGUAGE_SUPPORT_MATRIX[code] || LANGUAGE_SUPPORT_MATRIX.unknown,
    matched_markers: analysis.matched_markers,
    orthographic_search_key: analysis.orthographic_search_key,
  };
}
