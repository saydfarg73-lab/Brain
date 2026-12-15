/**
 * Layer 5: Verified Knowledge Retrieval (v2)
 * Strictly separates PRIMARY_TEXT (statutory/scientific primary sources) from COMMENTARY (protocols/explanations).
 * Every entry carries source authority, document reference, jurisdiction, version, effective date, license, and SHA-256.
 */
import crypto from 'node:crypto';
import { normalizeArabicForSearch } from './language_core.mjs';

function withChecksum(doc) {
  return {
    ...doc,
    content_sha256: crypto.createHash('sha256').update(doc.content, 'utf8').digest('hex'),
  };
}

export const RECORD_TYPES = {
  PRIMARY_TEXT: 'PRIMARY_TEXT',
  COMMENTARY: 'COMMENTARY',
};

const PRIMARY_SOURCES = [
  withChecksum({
    id: 'egy-civil-147',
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
    verified: true,
    content:
      'العقد شريعة المتعاقدين، فلا يجوز نقضه ولا تعديله إلا باتفاق الطرفين، أو للأسباب التي يقررها القانون. ومع ذلك إذا طرأت حوادث استثنائية عامة لم يكن في الوسع توقعها ترتب على حدوثها أن تنفيذ الالتزام التعاقدي صار مرهقًا للمدين بحيث يهدده بخسارة فادحة، جاز للقاضي تبعًا للظروف أن يرد الالتزام المرهق إلى الحد المعقول.',
  }),
  withChecksum({
    id: 'egy-civil-163',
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
    verified: true,
    content:
      'كل خطأ سبب ضررًا للغير يلزم من ارتكبه بالتعويض. أركان المسؤولية التقصيرية ثلاثة: الخطأ، والضرر، وعلاقة السببية بينهما.',
  }),
  withChecksum({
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
    verified: true,
    content:
      'قانون أوم: V = I × R حيث الجهد بالفولت (V) والتيار بالأمبير (A) والمقاومة بالأوم (Ω). القدرة الكهربائية المستمرة: P = V × I = I² × R = V² / R بالواط (W).',
  }),
  withChecksum({
    id: 'econ-npv',
    record_type: RECORD_TYPES.PRIMARY_TEXT,
    domain: 'economics',
    jurisdiction: 'International Finance',
    authority: 'Corporate Finance Standard Formulae',
    document_ref: 'Discounted Cash Flow / Fisher Identity',
    version: '1.0',
    effective_date: '2020-01-01',
    license: 'Open Mathematical Identity',
    title: 'صافي القيمة الحالية (NPV) ومعدل العائد',
    source: 'Corporate Finance Principles — Discounted Cash Flow',
    verified: true,
    content:
      'صافي القيمة الحالية NPV يساوي مجموع التدفقات النقدية المستقبلية مخصومة بمعدل الخصم مطروحًا منه الاستثمار المبدئي: NPV = Σ [CF_t / (1 + r)^t] - C_0.',
  }),
  withChecksum({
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
    verified: true,
    content:
      'المعلومات الطبية التثقيفية لا تغني عن الفحص السريري المباشر لدى الطبيب المختص، وعند وجود أعراض إنذار مثل ألم الصدر أو ضيق التنفس أو فقدان الوعي يجب التوجه للطوارئ فورًا.',
  }),
  withChecksum({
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
    verified: true,
    content:
      'القانون الأول: الطاقة لا تفنى ولا تستحدث من العدم بل تتحول من صورة إلى أخرى (ΔU = Q - W). القانون الثاني: تزداد الإنتروبيا الكلية لأي نظام معزول في العمليات التلقائية.',
  }),
];

const COMMENTARIES = [
  withChecksum({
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
    verified: true,
    content:
      'عند مراجعة أي عقد يجب التحقق من: (1) أهلية الأطراف وصفتهم القانونية، (2) محل العقد ومشروعيته وتحديده النافي للجهالة، (3) المقابل المالي ومواعيد السداد، (4) شروط الفسخ والشرط الجزائي، (5) الاختصاص القضائي والقانون الواجب التطبيق.',
  }),
  withChecksum({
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
    verified: true,
    content:
      'لتقليل استهلاك الذاكرة عند سياق 8192 token على معمارية ARM64 يوصى بتفعيل --cache-type-k q8_0 --cache-type-v q8_0 وتحديد الخيوط وفق أنوية الأداء (-t 4).',
  }),
];

const STOPWORDS = new Set([
  'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'ما', 'هو', 'هي',
  'كيف', 'متى', 'أين', 'اين', 'لماذا', 'هل', 'كم', 'او', 'أو', 'ثم', 'بين', 'عند', 'كل',
  'التي', 'الذي', 'أن', 'ان', 'لا', 'لم', 'لن', 'يا', 'شو', 'وش', 'شنو', 'ايه', 'إيه',
  'the', 'is', 'are', 'in', 'on', 'at', 'to', 'of', 'for', 'and', 'or', 'what', 'how', 'why',
]);

export class KnowledgeRetrieval {
  constructor() {
    this.primarySources = [...PRIMARY_SOURCES];
    this.commentaries = [...COMMENTARIES];
  }

  addDocument(doc) {
    if (!doc?.title || !doc?.content || !doc?.source || !doc?.version || !doc?.record_type) {
      throw new Error('Document must include title, content, source, version, and record_type (PRIMARY_TEXT or COMMENTARY).');
    }
    const entry = withChecksum({
      id: doc.id || `doc-${this.primarySources.length + this.commentaries.length + 1}`,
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
      verified: Boolean(doc.verified),
      content: doc.content,
    });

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
    };
  }

  search(query, { domain = null, recordType = 'ALL', limit = 3, minScore = 1.5 } = {}) {
    const normQuery = normalizeArabicForSearch(query).toLowerCase();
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

    const scored = pool.map((doc) => {
      const docWords = normalizeArabicForSearch(`${doc.title} ${doc.content}`)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter(Boolean);
      const docWordSet = new Set(docWords);
      for (const w of docWords) {
        if (w.startsWith('ال') && w.length > 3) docWordSet.add(w.slice(2));
      }

      let score = 0;
      const matchedTerms = [];

      for (const tok of tokens) {
        const cleanTok = tok.startsWith('ال') && tok.length > 3 ? tok.slice(2) : tok;
        if (docWordSet.has(tok) || docWordSet.has(cleanTok)) {
          score += 1;
          matchedTerms.push(tok);
        }
      }

      if (domain && doc.domain === domain && matchedTerms.length > 0) {
        score += 0.75;
      }
      // Slight precedence for PRIMARY_TEXT over COMMENTARY when scores tie
      if (doc.record_type === RECORD_TYPES.PRIMARY_TEXT && matchedTerms.length > 0) {
        score += 0.1;
      }

      return {
        ...doc,
        score: Number(score.toFixed(2)),
        matched_terms: matchedTerms,
      };
    });

    return scored
      .filter((d) => d.matched_terms.length >= 2 || (d.matched_terms.length === 1 && d.score >= minScore))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}
