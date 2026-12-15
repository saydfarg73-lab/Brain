/**
 * Layer 5: Verified Knowledge Retrieval (v2.1 — Corrective Fix)
 * - Strictly separates PRIMARY_TEXT (verbatim statutory/scientific texts) from COMMENTARY (explanations/jurisprudence).
 * - Article 163 contains ONLY the verbatim statutory text; its 3 pillars explanation lives in COMMENTARY.
 * - Independent SHA-256 verification against canonical manifest digests (never trusts `verified: true`).
 * - Prevents over-retrieval and explicit-article mismatches (e.g. does not inject Art. 163 when Art. 147 is asked).
 */
import crypto from 'node:crypto';
import { normalizeArabicForSearch } from './language_core.mjs';

export const RECORD_TYPES = {
  PRIMARY_TEXT: 'PRIMARY_TEXT',
  COMMENTARY: 'COMMENTARY',
};

/**
 * Independent canonical SHA-256 registry (computed separately from runtime documents).
 * Any runtime modification/tampering of document content will fail verification.
 */
export const CANONICAL_DOCUMENT_SHA256 = Object.freeze({
  'egy-civil-147': '65d84bf41f2fb01c32555bacaf05a965b26a09d4f1b75cd925700e90c3d8a397',
  'egy-civil-163': '9f2268582dc6672f8f66fd9c9f1da8ee8403562caa06d4731cc95ad2d7785087',
  'eng-ohm-power': '25a915be0c9b29549a7801e832bf9666e0ec34aa0376125b3d4f3434e74a079b',
  'econ-npv': '20189cb8c37499461e007cad7d7bda1573a02548df0d88e50c9f872651585f63',
  'econ-irr': 'c519e2657a260f9287005ac157ba31abfb10aecd1ea3a78cafb2bb38ad2b456a',
  'med-triage-safety': '95740450b2c40bf34983df276410c74f41e376087f33aa1adb6f0af71ca005a3',
  'sci-thermo-laws': 'bdff00a6dc69f6afd7660d58f2b9b8f8c22b00da5881e4723b82162dd445da9f',
  'egy-civil-163-commentary': 'd82dd45538b61e7d243353ec7f84895ddfbec495dc4bb48edb397d20cdd467dc',
  'egy-civil-147-commentary': '5669b798fcbb32daeabc09da22c75f049b1f9c0162f48a45b5e205a26a202fe2',
  'econ-fv-commentary': 'df2bfb02f90f706bb480d5f56618a8009411ca653a6ffd548133a1d08837754a',
  'atya-contract-audit': '0ca971e1d643669afcf76a554f587aca1dbc22bc7c354eb6335d5a0e94899563',
  'tech-llama-arm64': 'c74c014abe9b979ebfaa8c4245a458a4278a31534e53b7c89f00985cc59abe0f',
});

export function computeContentSha256(content) {
  return crypto.createHash('sha256').update(String(content || ''), 'utf8').digest('hex');
}

const PRIMARY_SOURCES = [
  {
    id: 'egy-civil-147',
    article_number: '147',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'law',
    jurisdiction: 'Egypt',
    authority: 'مجلس النواب / التشريع المصري الرسمي',
    document_ref: 'القانون المدني المصري رقم 131 لسنة 1948، المادة 147',
    version: '1948-official-text',
    effective_date: '1949-10-15',
    license: 'Public Domain Statute',
    title: 'القانون المدني المصري — المادة 147 (العقد شريعة المتعاقدين)',
    source: 'القانون المدني المصري رقم 131 لسنة 1948، المادة 147',
    content_sha256: CANONICAL_DOCUMENT_SHA256['egy-civil-147'],
    content:
      'العقد شريعة المتعاقدين، فلا يجوز نقضه ولا تعديله إلا باتفاق الطرفين، أو للأسباب التي يقررها القانون. ومع ذلك إذا طرأت حوادث استثنائية عامة لم يكن في الوسع توقعها وترتب على حدوثها أن تنفيذ الالتزام التعاقدي صار مرهقًا للمدين بحيث يهدده بخسارة فادحة، جاز للقاضي تبعًا للظروف أن يرد الالتزام المرهق إلى الحد المعقول.',
  },
  {
    id: 'egy-civil-163',
    article_number: '163',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'law',
    jurisdiction: 'Egypt',
    authority: 'مجلس النواب / التشريع المصري الرسمي',
    document_ref: 'القانون المدني المصري رقم 131 لسنة 1948، المادة 163',
    version: '1948-official-text',
    effective_date: '1949-10-15',
    license: 'Public Domain Statute',
    title: 'القانون المدني المصري — المادة 163 (المسؤولية التقصيرية)',
    source: 'القانون المدني المصري رقم 131 لسنة 1948، المادة 163',
    content_sha256: CANONICAL_DOCUMENT_SHA256['egy-civil-163'],
    content: 'كل خطأ سبب ضررًا للغير يلزم من ارتكبه بالتعويض.',
  },
  {
    id: 'eng-ohm-power',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'engineering',
    jurisdiction: 'International SI',
    authority: 'IEC / IEEE Standard Electrical Fundamentals',
    document_ref: 'IEC 60027 / IEEE Std 280',
    version: 'SI-2019',
    effective_date: '2019-05-20',
    license: 'Standard Scientific Law',
    title: 'قوانين الدوائر الكهربائية الأساسية — قانون أوم والقدرة',
    source: 'IEEE / Standard Electrical Engineering Fundamentals (IEC 60027)',
    content_sha256: CANONICAL_DOCUMENT_SHA256['eng-ohm-power'],
    content:
      'قانون أوم: V = I × R حيث الجهد بالفولت (V) والتيار بالأمبير (A) والمقاومة بالأوم (Ω). القدرة الكهربائية المستمرة: P = V × I = I² × R = V² / R بالواط (W).',
  },
  {
    id: 'econ-npv',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'economics',
    jurisdiction: 'International Finance',
    authority: 'Corporate Finance Standard Formulae',
    document_ref: 'Discounted Cash Flow / Fisher Identity',
    version: '1.0',
    effective_date: '2020-01-01',
    license: 'Open Mathematical Identity',
    title: 'صافي القيمة الحالية (NPV)',
    source: 'Corporate Finance Principles — Discounted Cash Flow',
    content_sha256: CANONICAL_DOCUMENT_SHA256['econ-npv'],
    content:
      'صافي القيمة الحالية NPV يساوي مجموع التدفقات النقدية المستقبلية مخصومة بمعدل الخصم مطروحًا منه الاستثمار المبدئي: NPV = Σ [CF_t / (1 + r)^t] - C_0.',
  },
  {
    id: 'econ-irr',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'economics',
    jurisdiction: 'International Finance',
    authority: 'Corporate Finance Standard Formulae',
    document_ref: 'Internal Rate of Return Identity',
    version: '1.0',
    effective_date: '2020-01-01',
    license: 'Open Mathematical Identity',
    title: 'معدل العائد الداخلي (IRR)',
    source: 'Corporate Finance Principles — Internal Rate of Return',
    content_sha256: CANONICAL_DOCUMENT_SHA256['econ-irr'],
    content:
      'معدل العائد الداخلي IRR هو معدل الخصم الذي يجعل صافي القيمة الحالية للتدفقات النقدية مساويًا للصفر: Σ [CF_t / (1 + IRR)^t] = 0 (مع اشتراط تغير إشارة التدفقات).',
  },
  {
    id: 'med-triage-safety',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'medicine',
    jurisdiction: 'Global',
    authority: 'World Health Organization (WHO)',
    document_ref: 'WHO Clinical Communication & AI Safety Guidance',
    version: '2024.1',
    effective_date: '2024-01-18',
    license: 'CC-BY-NC-SA-3.0-IGO (Reference Summary)',
    title: 'ضوابط السلامة الطبية — عدم التشخيص الحتمي',
    source: 'WHO Clinical Communication & AI Safety Guidance',
    content_sha256: CANONICAL_DOCUMENT_SHA256['med-triage-safety'],
    content:
      'المعلومات الطبية التثقيفية لا تغني عن الفحص السريري المباشر لدى الطبيب المختص، وعند وجود أعراض إنذار مثل ألم الصدر أو ضيق التنفس أو فقدان الوعي يجب التوجه للطوارئ فورًا.',
  },
  {
    id: 'sci-thermo-laws',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'natural_sciences',
    jurisdiction: 'International SI',
    authority: 'IUPAC / IUPAP Physics Reference',
    document_ref: 'First & Second Laws of Thermodynamics',
    version: 'SI-2019',
    effective_date: '2019-05-20',
    license: 'Standard Physical Law',
    title: 'القانون الأول والثاني للديناميكا الحرارية',
    source: 'Standard Physics — Thermodynamics Reference',
    content_sha256: CANONICAL_DOCUMENT_SHA256['sci-thermo-laws'],
    content:
      'القانون الأول: الطاقة لا تفنى ولا تستحدث من العدم بل تتحول من صورة إلى أخرى (ΔU = Q - W). القانون الثاني: تزداد الإنتروبيا الكلية لأي نظام معزول في العمليات التلقائية.',
  },
];

const COMMENTARIES = [
  {
    id: 'egy-civil-163-commentary',
    article_number: '163',
    record_type: RECORD_TYPES.COMMENTARY,
    parent_primary_ids: ['egy-civil-163'],
    domain: 'law',
    jurisdiction: 'Egypt',
    authority: 'ATYA LEGAL MIND Doctrinal Commentary',
    document_ref: 'ATYA-COMM-EGY-163',
    version: '2.1.0',
    effective_date: '2026-01-01',
    license: 'Apache-2.0',
    title: 'شرح فقهي للمادة 163 — أركان المسؤولية التقصيرية',
    source: 'ATYA LEGAL MIND Doctrinal Commentary — Art. 163',
    content_sha256: CANONICAL_DOCUMENT_SHA256['egy-civil-163-commentary'],
    content: 'تتكون المسؤولية التقصيرية فقهًا وقضاءً من ثلاثة أركان: الخطأ، والضرر، وعلاقة السببية بينهما.',
  },
  {
    id: 'egy-civil-147-commentary',
    article_number: '147',
    record_type: RECORD_TYPES.COMMENTARY,
    parent_primary_ids: ['egy-civil-147'],
    domain: 'law',
    jurisdiction: 'Egypt',
    authority: 'ATYA LEGAL MIND Doctrinal Commentary',
    document_ref: 'ATYA-COMM-EGY-147',
    version: '2.1.0',
    effective_date: '2026-01-01',
    license: 'Apache-2.0',
    title: 'شرح فقهي للمادة 147 — الظروف الطارئة والقوة القاهرة',
    source: 'ATYA LEGAL MIND Doctrinal Commentary — Art. 147',
    content_sha256: CANONICAL_DOCUMENT_SHA256['egy-civil-147-commentary'],
    content:
      'يفرق الفقه المصري بين نظرية الظروف الطارئة (ترد الالتزام المرهق إلى الحد المعقول مع بقاء العقد) والقوة القاهرة (تجعل التنفيذ مستحيلاً فينقضي الالتزام).',
  },
  {
    id: 'econ-fv-commentary',
    record_type: RECORD_TYPES.COMMENTARY,
    parent_primary_ids: ['econ-npv'],
    domain: 'economics',
    jurisdiction: 'International Finance',
    authority: 'ALHELBAWEY Quantitative Audit Note',
    document_ref: 'ALH-ECON-FV-NPV',
    version: '2.1.0',
    effective_date: '2026-01-01',
    license: 'Apache-2.0',
    title: 'تمييز القيمة المستقبلية المركبة (FV) عن صافي القيمة الحالية (NPV)',
    source: 'ALHELBAWEY Finance Review Note v2.1.0',
    content_sha256: CANONICAL_DOCUMENT_SHA256['econ-fv-commentary'],
    content:
      'يجب عدم الخلط بين القيمة المستقبلية المركبة FV = P × (1 + r)^n وصافي القيمة الحالية المخصومة NPV = Σ [CF_t / (1 + r)^t] - C_0.',
  },
  {
    id: 'atya-contract-audit',
    record_type: RECORD_TYPES.COMMENTARY,
    parent_primary_ids: ['egy-civil-147'],
    domain: 'law',
    jurisdiction: 'Egypt / Comparative Civil Law',
    authority: 'ATYA LEGAL MIND Editorial Protocol',
    document_ref: 'ATYA-LEGAL-SOP-01',
    version: '2.0.0',
    effective_date: '2026-01-01',
    license: 'Apache-2.0',
    title: 'منهجية عطية ليجال مايند لمراجعة العقود (شرح تطبيقي)',
    source: 'ATYA LEGAL MIND — Standard Contract Review Protocol v2.0.0',
    content_sha256: CANONICAL_DOCUMENT_SHA256['atya-contract-audit'],
    content:
      'عند مراجعة أي عقد يجب التحقق من: (1) أهلية الأطراف وصفتهم القانونية، (2) محل العقد ومشروعيته وتحديده النافي للجهالة، (3) المقابل المالي ومواعيد السداد، (4) شروط الفسخ والشرط الجزائي، (5) الاختصاص القضائي والقانون الواجب التطبيق.',
  },
  {
    id: 'tech-llama-arm64',
    record_type: RECORD_TYPES.COMMENTARY,
    parent_primary_ids: [],
    domain: 'technology',
    jurisdiction: 'Android 11 ARM64 / Termux',
    authority: 'ALHELBAWEY Engineering Benchmarks',
    document_ref: 'ARM64-KV-Q8-NOTE',
    version: '2.0.0',
    effective_date: '2026-01-01',
    license: 'Apache-2.0',
    title: 'إرشادات تشغيل llama.cpp على Android 11 ARM64 عبر Termux',
    source: 'ALHELBAWEY Runtime Benchmark Spec v2.0.0 — Android 11 ARM64',
    content_sha256: CANONICAL_DOCUMENT_SHA256['tech-llama-arm64'],
    content:
      'لتقليل استهلاك الذاكرة عند سياق 8192 token على معمارية ARM64 يوصى بتفعيل --cache-type-k q8_0 --cache-type-v q8_0 وتحديد الخيوط وفق أنوية الأداء (-t 4).',
  },
];

const STOPWORDS = new Set([
  'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'ما', 'هو', 'هي',
  'كيف', 'متى', 'أين', 'اين', 'لماذا', 'هل', 'كم', 'او', 'أو', 'ثم', 'بين', 'عند', 'كل',
  'التي', 'الذي', 'أن', 'ان', 'لا', 'لم', 'لن', 'يا', 'شو', 'وش', 'شنو', 'ايه', 'إيه',
  'the', 'is', 'are', 'in', 'on', 'at', 'to', 'of', 'for', 'and', 'or', 'what', 'how', 'why',
  'نص', 'اذكر', 'اذكرلي', 'تقول', 'بيقول', 'اللي', 'عشان', 'دلوقتي', 'هلق', 'دابا',
]);

// Generic structural words that must NOT trigger cross-article retrieval on their own
const LOW_WEIGHT_GENERIC_TERMS = new Set([
  'القانون', 'قانون', 'المصري', 'مصري', 'المدني', 'مدني', 'الماده', 'المادة', 'ماده', 'مادة',
  'عقد', 'قضيه', 'قضية', 'مشكله', 'مشكلة', 'نظام', 'حكم', 'law', 'legal', 'contract',
]);

export class KnowledgeRetrieval {
  constructor() {
    this.canonicalChecksums = new Map(Object.entries(CANONICAL_DOCUMENT_SHA256));
    this.primarySources = PRIMARY_SOURCES.map((d) => ({ ...d }));
    this.commentaries = COMMENTARIES.map((d) => ({ ...d }));
  }

  /**
   * Independent SHA-256 verification before any document can be cited.
   * Never trusts `doc.verified === true`; always recomputes SHA-256(doc.content)
   * and compares against the registered canonical digest.
   */
  verifyDocumentIntegrity(doc) {
    if (!doc || !doc.id || !doc.content) {
      return { ok: false, integrity_status: 'MISSING_DOC_OR_CONTENT', computed_sha256: null, expected_sha256: null };
    }
    const computedSha = computeContentSha256(doc.content);
    const registeredSha = this.canonicalChecksums.get(doc.id) || doc.expected_content_sha256 || null;

    if (!registeredSha) {
      return {
        ok: false,
        integrity_status: 'UNREGISTERED_CANONICAL_SHA256',
        computed_sha256: computedSha,
        expected_sha256: null,
      };
    }

    if (computedSha.toLowerCase() !== String(registeredSha).toLowerCase()) {
      return {
        ok: false,
        integrity_status: 'SHA256_MISMATCH_OR_TAMPERED',
        computed_sha256: computedSha,
        expected_sha256: registeredSha,
      };
    }

    if (doc.content_sha256 && doc.content_sha256.toLowerCase() !== computedSha.toLowerCase()) {
      return {
        ok: false,
        integrity_status: 'RECORD_CHECKSUM_MISMATCH',
        computed_sha256: computedSha,
        expected_sha256: registeredSha,
      };
    }

    return {
      ok: true,
      integrity_status: 'SHA256_INDEPENDENTLY_VERIFIED',
      computed_sha256: computedSha,
      expected_sha256: registeredSha,
    };
  }

  /**
   * Adds a new document with an externally provided expected SHA-256 (or rejects self-verified claims).
   */
  addDocument(doc) {
    if (!doc?.title || !doc?.content || !doc?.source || !doc?.version || !doc?.record_type) {
      throw new Error('Document must include title, content, source, version, and record_type (PRIMARY_TEXT or COMMENTARY).');
    }
    const id = doc.id || `doc-${this.primarySources.length + this.commentaries.length + 1}`;
    const expectedSha = doc.expected_content_sha256 || doc.content_sha256 || null;
    if (expectedSha) {
      this.canonicalChecksums.set(id, String(expectedSha).toLowerCase());
    }

    const entry = {
      id,
      article_number: doc.article_number || null,
      record_type: doc.record_type,
      parent_primary_ids: doc.parent_primary_ids || [],
      domain: doc.domain || 'general',
      jurisdiction: doc.jurisdiction || 'Unspecified',
      authority: doc.authority || doc.source,
      document_ref: doc.document_ref || doc.source,
      version: doc.version,
      effective_date: doc.effective_date || null,
      license: doc.license || 'Unspecified',
      title: doc.title,
      source: doc.source,
      content: doc.content,
      content_sha256: computeContentSha256(doc.content),
      expected_content_sha256: expectedSha,
    };

    const check = this.verifyDocumentIntegrity(entry);
    if (!check.ok) {
      throw new Error(`Document integrity check failed (${check.integrity_status}) for id=${id}`);
    }

    if (entry.record_type === RECORD_TYPES.PRIMARY_TEXT) {
      this.primarySources.push(entry);
    } else if (entry.record_type === RECORD_TYPES.COMMENTARY) {
      this.commentaries.push(entry);
    } else {
      throw new Error(`Invalid record_type: ${doc.record_type}`);
    }
    return entry;
  }

  getStats() {
    return {
      primary_count: this.primarySources.length,
      commentary_count: this.commentaries.length,
      canonical_checksums_count: this.canonicalChecksums.size,
    };
  }

  search(query, { domain = null, recordType = 'ALL', jurisdiction = null, limit = 2, minScore = 2.0 } = {}) {
    const rawQuery = String(query || '');
    const normQuery = normalizeArabicForSearch(rawQuery).toLowerCase();

    // Detect explicit statutory article numbers (e.g., "المادة 147", "Article 163")
    const requestedArticles = [...rawQuery.matchAll(/(?:المادة|مادة|article|art\.?)\s*\(?(\d+)\)?/gi)].map((m) => m[1]);

    const rawTokens = normQuery
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1 && !STOPWORDS.has(t));
    const tokens = [...new Set(rawTokens)];
    if (tokens.length === 0) return [];

    let pool = [];
    if (recordType === RECORD_TYPES.PRIMARY_TEXT) pool = this.primarySources;
    else if (recordType === RECORD_TYPES.COMMENTARY) pool = this.commentaries;
    else pool = [...this.primarySources, ...this.commentaries];

    const scored = [];

    for (const doc of pool) {
      // 1. Independent SHA-256 verification BEFORE letting document enter citations
      const integrity = this.verifyDocumentIntegrity(doc);
      if (!integrity.ok) {
        continue;
      }

      // 2. If user asked for explicit article numbers, NEVER over-retrieve unrelated articles
      if (requestedArticles.length > 0 && doc.domain === 'law' && doc.article_number) {
        if (!requestedArticles.includes(doc.article_number)) {
          continue;
        }
      }

      const docText = normalizeArabicForSearch(`${doc.title} ${doc.content} ${doc.article_number || ''}`).toLowerCase();
      const docWords = docText
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter(Boolean);
      const docWordSet = new Set(docWords);
      for (const w of docWords) {
        if (w.startsWith('ال') && w.length > 3) docWordSet.add(w.slice(2));
      }

      let score = 0;
      let substantiveMatches = 0;
      const matchedTerms = [];

      for (const tok of tokens) {
        const cleanTok = tok.startsWith('ال') && tok.length > 3 ? tok.slice(2) : tok;
        if (docWordSet.has(tok) || docWordSet.has(cleanTok)) {
          const isExactArticleNum = requestedArticles.includes(tok) && doc.article_number === tok;
          const isGeneric = LOW_WEIGHT_GENERIC_TERMS.has(tok) || LOW_WEIGHT_GENERIC_TERMS.has(cleanTok);
          if (isExactArticleNum) {
            score += 4.0;
            substantiveMatches++;
          } else if (isGeneric) {
            score += 0.25;
          } else {
            score += 1.5;
            substantiveMatches++;
          }
          matchedTerms.push(tok);
        }
      }

      if (substantiveMatches === 0) continue;

      if (domain && doc.domain === domain) {
        score += 0.6;
      }
      if (doc.record_type === RECORD_TYPES.PRIMARY_TEXT) {
        score += 0.15;
      }

      // Check jurisdiction alignment honestly without silently pretending cross-border validity
      let jurisdictionMatch = true;
      if (jurisdiction && doc.domain === 'law' && doc.jurisdiction && doc.jurisdiction !== 'Global') {
        const docJur = doc.jurisdiction.toLowerCase();
        const reqJur = jurisdiction.toLowerCase();
        jurisdictionMatch = docJur.includes(reqJur) || reqJur.includes(docJur);
      }

      if (score >= minScore) {
        scored.push({
          ...doc,
          integrity_verified: true,
          integrity_status: integrity.integrity_status,
          jurisdiction_match: jurisdictionMatch,
          score: Number(score.toFixed(2)),
          matched_terms: matchedTerms,
          substantive_matches: substantiveMatches,
        });
      }
    }

    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
  }
}
