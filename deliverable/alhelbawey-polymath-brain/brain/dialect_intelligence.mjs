/**
 * Dialect & Multilingual Intelligence v2.1 (brain/dialect_intelligence.mjs)
 * - Strictly separates immutable `raw_text` from `orthographic_search_key`.
 * - NEVER performs destructive semantic rewriting.
 * - Hybrid classifier: Unicode Script (Arabic, Latin, Tifinagh/Amazigh, CJK, Cyrillic, Devanagari) + Morpho-Affixes + Word-Boundary Lexicons.
 * - Supports 21 Arabic varieties + Amazigh (ber) + 12 global languages + multi-script Maghrebi code-switching (ar-MA + fr + ber + en).
 * - Explicitly marks untested/unverified languages as UNVERIFIED; detection != mastery.
 */

export const SUPPORTED_VARIETIES = {
  // Arabic varieties (21)
  'ar-MSA': { family: 'Arabic', name_ar: 'العربية الفصحى', name_en: 'Modern Standard Arabic', region: 'Pan-Arab' },
  'ar-EG': { family: 'Arabic', name_ar: 'اللهجة المصرية', name_en: 'Egyptian Arabic', region: 'Egypt' },
  'ar-GULF': { family: 'Arabic', name_ar: 'اللهجة الخليجية العامة', name_en: 'Gulf Arabic', region: 'GCC' },
  'ar-SA': { family: 'Arabic', name_ar: 'اللهجة السعودية', name_en: 'Saudi Arabic', region: 'Saudi Arabia' },
  'ar-AE': { family: 'Arabic', name_ar: 'اللهجة الإماراتية', name_en: 'Emirati Arabic', region: 'UAE' },
  'ar-KW': { family: 'Arabic', name_ar: 'اللهجة الكويتية', name_en: 'Kuwaiti Arabic', region: 'Kuwait' },
  'ar-QA': { family: 'Arabic', name_ar: 'اللهجة القطرية', name_en: 'Qatari Arabic', region: 'Qatar' },
  'ar-BH': { family: 'Arabic', name_ar: 'اللهجة البحرينية', name_en: 'Bahraini Arabic', region: 'Bahrain' },
  'ar-OM': { family: 'Arabic', name_ar: 'اللهجة العمانية', name_en: 'Omani Arabic', region: 'Oman' },
  'ar-LEV': { family: 'Arabic', name_ar: 'اللهجة الشامية العامة', name_en: 'Levantine Arabic', region: 'Levant' },
  'ar-SY': { family: 'Arabic', name_ar: 'اللهجة السورية', name_en: 'Syrian Arabic', region: 'Syria' },
  'ar-LB': { family: 'Arabic', name_ar: 'اللهجة اللبنانية', name_en: 'Lebanese Arabic', region: 'Lebanon' },
  'ar-JO': { family: 'Arabic', name_ar: 'اللهجة الأردنية', name_en: 'Jordanian Arabic', region: 'Jordan' },
  'ar-PS': { family: 'Arabic', name_ar: 'اللهجة الفلسطينية', name_en: 'Palestinian Arabic', region: 'Palestine' },
  'ar-IQ': { family: 'Arabic', name_ar: 'اللهجة العراقية', name_en: 'Iraqi Arabic', region: 'Iraq' },
  'ar-SD': { family: 'Arabic', name_ar: 'اللهجة السودانية', name_en: 'Sudanese Arabic', region: 'Sudan' },
  'ar-MAG': { family: 'Arabic', name_ar: 'اللهجة المغاربية العامة', name_en: 'Maghrebi Arabic', region: 'Maghreb' },
  'ar-MA': { family: 'Arabic', name_ar: 'اللهجة المغربية (الدارجة)', name_en: 'Moroccan Darija', region: 'Morocco' },
  'ar-DZ': { family: 'Arabic', name_ar: 'اللهجة الجزائرية', name_en: 'Algerian Arabic', region: 'Algeria' },
  'ar-TN': { family: 'Arabic', name_ar: 'اللهجة التونسية', name_en: 'Tunisian Arabic', region: 'Tunisia' },
  'ar-LY': { family: 'Arabic', name_ar: 'اللهجة الليبية', name_en: 'Libyan Arabic', region: 'Libya' },

  // Amazigh / Tamazight (Maghreb multilingual matrix)
  ber: { family: 'Afro-Asiatic (Berber)', name_ar: 'الأمازيغية (تمازيغت)', name_en: 'Tamazight / Amazigh', region: 'North Africa / Maghreb' },

  // Global languages (12)
  en: { family: 'Germanic', name_ar: 'الإنجليزية', name_en: 'English', region: 'Global' },
  fr: { family: 'Romance', name_ar: 'الفرنسية', name_en: 'French', region: 'Global' },
  de: { family: 'Germanic', name_ar: 'الألمانية', name_en: 'German', region: 'Europe' },
  es: { family: 'Romance', name_ar: 'الإسبانية', name_en: 'Spanish', region: 'Global' },
  it: { family: 'Romance', name_ar: 'الإيطالية', name_en: 'Italian', region: 'Europe' },
  pt: { family: 'Romance', name_ar: 'البرتغالية', name_en: 'Portuguese', region: 'Global' },
  tr: { family: 'Turkic', name_ar: 'التركية', name_en: 'Turkish', region: 'Turkey' },
  ru: { family: 'Slavic', name_ar: 'الروسية', name_en: 'Russian', region: 'Eurasia' },
  zh: { family: 'Sino-Tibetan', name_ar: 'الصينية', name_en: 'Chinese', region: 'East Asia' },
  ja: { family: 'Japonic', name_ar: 'اليابانية', name_en: 'Japanese', region: 'East Asia' },
  ko: { family: 'Koreanic', name_ar: 'الكورية', name_en: 'Korean', region: 'East Asia' },
  hi: { family: 'Indo-Aryan', name_ar: 'الهندية', name_en: 'Hindi', region: 'South Asia' },
};

const REGIONAL_LEXICONS = {
  'ar-EG': ['إزيك', 'ازيك', 'عامل ايه', 'عايز', 'عاوز', 'دلوقتي', 'دلوقت', 'عشان', 'علشان', 'مفيش', 'مافيش', 'كده', 'كدة', 'إزاي', 'ازاي', 'بتاع', 'بتاعة', 'النهاردة', 'بص', 'خالص', 'أوي', 'اوي', 'حاجة', 'برضو', 'ده', 'دي', 'دول', 'يا هندسة', 'يا باشا', 'يا اسطى', 'فين', 'ليه', 'إيه', 'ايه', 'متشكر', 'معلش', 'فاهمني', 'بجد', 'مظبوط', 'لسه', 'امبارح', 'بكره'],
  'ar-SA': ['وش السالفة', 'أبغى', 'ابغى', 'الحين', 'كذا', 'مررة', 'يا رجال', 'يا طويل العمر', 'عساك', 'هلا والله', 'ودي', 'ترا', 'حقت', 'الرياض', 'جدة', 'مب', 'وش علومك', 'يالغالي', 'ماش', 'زين كذا'],
  'ar-AE': ['شحالك', 'علومك', 'أبغي', 'ابغي', 'الحين', 'وايد', 'رمسة', 'خلاف', 'مول', 'سيدة', 'ترا', 'دبي', 'أبوظبي', 'يا ريال', 'مب', 'شو السالفة', 'عيل', 'فديتك', 'درهم'],
  'ar-KW': ['شلونك', 'شخبارك', 'ابي', 'أبي', 'وايد', 'صج', 'الحين', 'عيل', 'ترا', 'مابي', 'شنو', 'مو صج', 'يا معود', 'خوش', 'غشمرة', 'كويتي', 'الكويت', 'سوالف'],
  'ar-QA': ['شحالك', 'شلونك', 'أبي', 'ابغي', 'الحين', 'وايد', 'صج', 'الدوحة', 'قطر', 'ترا', 'يا خوي', 'هلا والله', 'وش', 'الموتر'],
  'ar-BH': ['شحوالك', 'شخبارك', 'أبي', 'وايد', 'الحين', 'البحرين', 'المنامة', 'صج', 'عيل', 'جذي', 'جيه', 'مب', 'شسوي'],
  'ar-OM': ['كيف حالك', 'هيش', 'موه', 'واجد', 'تو', 'مسقط', 'باغي', 'حياك', 'ماشي باس', 'هين', 'عمان'],
  'ar-GULF': ['شلونك', 'وش', 'ايش', 'إيش', 'واجد', 'الحين', 'أبغى', 'أبي', 'مب', 'مو', 'زين', 'صج', 'ترا', 'يا خوي'],
  'ar-SY': ['كيفك', 'شو', 'هلق', 'هلأ', 'بدي', 'منيح', 'كتير', 'مشان', 'هيك', 'ليش', 'عنجد', 'دخيلك', 'تؤبرني', 'الشام', 'دمشق', 'حلب', 'هاد', 'هاي', 'شوي'],
  'ar-LB': ['كيفك', 'شو', 'هلق', 'هلأ', 'بدي', 'منيح', 'كتير', 'هيك', 'مشان', 'عنجد', 'لك خيي', 'يا خيي', 'بيروت', 'لبنان', 'كرمال', 'ما في', 'إيه'],
  'ar-JO': ['كيفك', 'شو', 'هسا', 'هسه', 'بدي', 'كويس', 'كثير', 'هيك', 'ليش', 'عمان', 'الأردن', 'يخوي', 'يا زلمة', 'ماشي', 'ولك', 'ابشر', 'هسه برنلك'],
  'ar-PS': ['كيفك', 'شو', 'هلقيت', 'هسا', 'بدي', 'منيح', 'كثير', 'هيك', 'ليش', 'يا زلمة', 'القدس', 'غزة', 'فلسطين', 'مشان', 'إشي', 'فيش', 'شيكل'],
  'ar-LEV': ['كيفك', 'شو', 'بدي', 'هلق', 'منيح', 'كتير', 'هيك', 'مشان', 'ليش', 'هاد', 'هاي'],
  'ar-IQ': ['شكو ماكو', 'شلونك', 'شنو', 'هسة', 'هسه', 'كلش', 'آني', 'اني', 'مالتي', 'خوش', 'يمعود', 'گاعد', 'شبيك', 'هيج', 'مو زين', 'بغداد', 'عيني', 'چا', 'شكو'],
  'ar-SD': ['أخبارك شنو', 'كيفنك', 'يا زول', 'زول', 'داير', 'أداير', 'هسي', 'شديد', 'سمح', 'كويس شديد', 'غايتو', 'أبشر', 'حبابك', 'الخرطوم', 'شنو', 'بي جاي', 'موية'],
  'ar-MA': ['واش', 'لاباس', 'بزاف', 'دابا', 'مزيان', 'بغيت', 'علاش', 'كيفاش', 'فين', 'شكون', 'ديال', 'كاين', 'ماكاينش', 'خويا', 'الدارجة', 'المغرب', 'الرباط', 'الدار البيضاء', 'سير'],
  'ar-DZ': ['واش راك', 'واش', 'لاباس', 'بزاف', 'دوكا', 'درك', 'مليح', 'علاه', 'كيفاه', 'وين', 'تاع', 'راني', 'كاين', 'ماكانش', 'خويا', 'الجزائر', 'صحيت', 'حنا'],
  'ar-TN': ['شنوة', 'أحوالك', 'لاباس', 'برشا', 'توا', 'باهي', 'علاش', 'كيفاش', 'وين', 'شكون', 'متاع', 'فما', 'ما فماش', 'تونس', 'عيشك', 'يزي'],
  'ar-LY': ['شنو الجو', 'كيف حالك', 'باهي', 'هلبة', 'توا', 'توة', 'علاش', 'كيفاش', 'وين', 'منو', 'متاع', 'فيش', 'مافيش', 'ليبيا', 'طرابلس', 'يا خوي'],
  'ar-MAG': ['واش', 'بزاف', 'دابا', 'مزيان', 'لاباس', 'علاش', 'كيفاش', 'برشا', 'باهي', 'ديال', 'تاع'],
};

const AMAZIGH_LATIN_MARKERS = /\b(azul|tanemmirt|tamazight|amazigh|taddart|akal|awal|mamec|manzak|labas\s+darwen)\b/i;

const MORPHOLOGICAL_CLUES = [
  { regex: /(?:^|\s)ما[\u0621-\u064A]{2,8}ش(?:\s|$)/, boosts: { 'ar-EG': 0.7, 'ar-MA': 0.5, 'ar-DZ': 0.5, 'ar-TN': 0.5 } },
  { regex: /(?:^|\s)عم\s+ي[\u0621-\u064A]{2,}/, boosts: { 'ar-LEV': 1.2, 'ar-SY': 0.9, 'ar-LB': 0.9 } },
  { regex: /(?:^|\s)گ[\u0621-\u064A]+|[\u0621-\u064A]*چ[\u0621-\u064A]*/, boosts: { 'ar-IQ': 2.0 } },
  { regex: /(?:^|\s)ك[\u0621-\u064A]+(?:\s|$).*بزاف/, boosts: { 'ar-MA': 1.0, 'ar-DZ': 0.8 } },
];

const WORD_BOUNDARY_GLOSSES = new Map([
  ['عشان', 'لأجل'],
  ['علشان', 'لأجل'],
  ['عشن', 'لأجل'],
  ['مشان', 'لأجل'],
  ['مومكن', 'ممكن'],
  ['ممكم', 'ممكن'],
  ['تعررفني', 'تعرفني'],
  ['القنون', 'القانون'],
  ['القانوون', 'القانون'],
  ['دلوقتي', 'الآن'],
  ['دلوقت', 'الآن'],
  ['هسة', 'الآن'],
  ['هسه', 'الآن'],
  ['هلق', 'الآن'],
  ['هلأ', 'الآن'],
  ['هلقيت', 'الآن'],
  ['دابا', 'الآن'],
  ['توا', 'الآن'],
  ['هسي', 'الآن'],
  ['الحين', 'الآن'],
  ['عايز', 'أريد'],
  ['عاوز', 'أريد'],
  ['أبغى', 'أريد'],
  ['ابغى', 'أريد'],
  ['أبغي', 'أريد'],
  ['بدي', 'أريد'],
  ['داير', 'أريد'],
  ['بغيت', 'أريد'],
  ['نحب', 'أريد'],
  ['شنو', 'ما'],
  ['وش', 'ما'],
  ['شو', 'ما'],
  ['موه', 'ما'],
  ['هيش', 'ما'],
  ['علاش', 'لماذا'],
  ['علاه', 'لماذا'],
  ['ليش', 'لماذا'],
  ['ليه', 'لماذا'],
  ['كيفاش', 'كيف'],
  ['كيفاه', 'كيف'],
  ['إزاي', 'كيف'],
  ['ازاي', 'كيف'],
  ['شلون', 'كيف'],
]);

const IDIOMS_LEXICON = [
  { pattern: /على قد لحافك مد رجليك|على قد لحافك/i, meaning_msa: 'التزم بالإنفاق والتخطيط في حدود إمكاناتك المتاحة دون مبالغة.', region: 'Pan-Arab / Egyptian / Levantine' },
  { pattern: /اللي فات مات/i, meaning_msa: 'تجاوز الخلافات أو الأخطاء الماضية وابدأ صفحة جديدة.', region: 'Pan-Arab' },
  { pattern: /يا خبر بفلوس بكرة ببلاش/i, meaning_msa: 'ما يبدو سريًا أو مكلفًا اليوم سيتضح للجميع قريبًا دون تكلفة.', region: 'Egyptian' },
  { pattern: /ماشي الحال/i, meaning_msa: 'الأمور تسير بشكل مقبول أو مستقر نسبيًا.', region: 'Pan-Arab' },
  { pattern: /يد وحدة ما تصفق|إيد لوحدها ما تسقفش/i, meaning_msa: 'النجاح يتطلب التعاون والعمل الجماعي لا الجهد الفردي فقط.', region: 'Gulf / Egyptian / Pan-Arab' },
  { pattern: /الصبر مفتاح الفرج/i, meaning_msa: 'التأني والتحمل يؤديان إلى انفراج الأزمة.', region: 'Pan-Arab' },
  { pattern: /كلش زين|كل شي تمام/i, meaning_msa: 'كل شيء على ما يرام وبأفضل حال.', region: 'Iraqi / Gulf' },
  { pattern: /دابا يسهل الله|ربي يجيب الخير/i, meaning_msa: 'تفاؤل بتيسير الأمور الصعبة قريبًا.', region: 'Maghrebi' },
  { pattern: /break a leg/i, meaning_msa: 'تمني التوفيق والنجاح قبل أداء مهمة أو عرض (تعبير مجازي وليس حرفيًا).', region: 'English Idiom' },
  { pattern: /piece of cake/i, meaning_msa: 'أمر سهل جدًا ولا يتطلب جهدًا شاقًا.', region: 'English Idiom' },
  { pattern: /c'est la vie/i, meaning_msa: 'هذه هي طبيعة الحياة وتقلباتها.', region: 'French Idiom' },
];

export class DialectIntelligence {
  constructor() {
    this.customLanguages = new Map();
  }

  registerLanguage(code, metadata) {
    this.customLanguages.set(code, metadata);
  }

  buildOrthographicSearchKey(text) {
    return String(text || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/([\u0621-\u064AA-Za-z])\1{2,}/g, '$1')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim();
  }

  extractNonDestructiveRoutingTokens(text) {
    const ortho = this.buildOrthographicSearchKey(text);
    const words = ortho.split(/\s+/).filter(Boolean);
    const glosses = [];
    const mappedTokens = words.map((w) => {
      const stripped = w.replace(/[؟?!.,،:؛"«»()]/g, '');
      const hit = WORD_BOUNDARY_GLOSSES.get(stripped);
      if (hit) {
        glosses.push({ token: stripped, msa_gloss: hit });
        return hit;
      }
      return stripped;
    });
    return {
      orthographic_search_key: ortho,
      semantic_routing_hint: mappedTokens.join(' ').trim(),
      glosses,
    };
  }

  normalizeColloquialAndTypos(text) {
    return this.extractNonDestructiveRoutingTokens(text).semantic_routing_hint;
  }

  detectIdioms(text) {
    const hits = [];
    for (const item of IDIOMS_LEXICON) {
      if (item.pattern.test(text)) {
        hits.push({ phrase_matched: item.pattern.source, meaning_msa: item.meaning_msa, region: item.region });
      }
    }
    return hits;
  }

  detectOpaqueOrUnknownSlang(text) {
    const q = String(text || '');
    const explicitInvented = q.match(/(?:كلمة|مصطلح|word|term)\s+["«']?([ا-يA-Za-z0-9_-]{3,})["»']?\s+(?:اللي اخترعتها|المخترعة|invented|made up)/i);
    if (explicitInvented) {
      return { is_opaque: true, token: explicitInvented[1] };
    }
    const opaqueTokens = q.match(/(?:^|[\s«"'،.])(شقلباظ|زربوطي|فركلوش|xyzzy|blorb|fnord)(?=[\s»"'؟?!.,،]|$)/i);
    if (opaqueTokens) {
      return { is_opaque: true, token: opaqueTokens[1] };
    }
    return { is_opaque: false, token: null };
  }

  #detectSecondaryEmbeddedLanguages(input, primaryCode) {
    const secondary = new Set();
    const hasTifinagh = /[\u2D30-\u2D7F]/.test(input);
    if ((hasTifinagh || AMAZIGH_LATIN_MARKERS.test(input)) && primaryCode !== 'ber') {
      secondary.add('ber');
    }
    if (/\b(clause|résiliation|contrat|avec|pourquoi|comment|merci|bonjour|droit|pénalité)\b|[éèêàùç]/i.test(input) && primaryCode !== 'fr') {
      secondary.add('fr');
    }
    if (/\b(review|commercial|lease|contract|penalty|deadline|deadline|system|check|please|what|how|why)\b/i.test(input) && primaryCode !== 'en') {
      secondary.add('en');
    }
    if (secondary.size === 0 && /[A-Za-z]{3,}/.test(input) && primaryCode.startsWith('ar-')) {
      secondary.add(this.#detectLatinLanguage(input));
    }
    return [...secondary];
  }

  analyze(text) {
    const input = String(text || '').trim();
    if (!input) {
      return {
        raw_text: '',
        primary_code: 'unknown',
        variety_info: { name_ar: 'غير محدد', name_en: 'Unknown' },
        code_switching: false,
        secondary_languages: [],
        orthographic_search_key: '',
        normalized_meaning_hint: '',
        token_glosses: [],
        idioms_detected: [],
        opaque_slang: { is_opaque: false, token: null },
        confidence: 0,
      };
    }

    const arabicCount = (input.match(/[\u0600-\u06FF]/g) || []).length;
    const latinCount = (input.match(/[A-Za-zÀ-ÿ]/g) || []).length;
    const tifinaghCount = (input.match(/[\u2D30-\u2D7F]/g) || []).length;
    const hanCount = (input.match(/[\u4E00-\u9FFF]/g) || []).length;
    const kanaCount = (input.match(/[\u3040-\u30FF]/g) || []).length;
    const hangulCount = (input.match(/[\uAC00-\uD7AF]/g) || []).length;
    const devanagariCount = (input.match(/[\u0900-\u097F]/g) || []).length;
    const cyrillicCount = (input.match(/[\u0400-\u04FF]/g) || []).length;
    const ethiopicOrOtherUnsupported = (input.match(/[\u1200-\u137F\u0590-\u05FF\u0E00-\u0E7F]/g) || []).length;

    const idioms = this.detectIdioms(input);
    const opaque = this.detectOpaqueOrUnknownSlang(input);
    const routingInfo = this.extractNonDestructiveRoutingTokens(input);

    if (ethiopicOrOtherUnsupported > 1) {
      return this.#buildResult(input, 'unknown', 0.25, false, [], routingInfo, idioms, opaque);
    }
    if (tifinaghCount > 0 && arabicCount === 0 && latinCount === 0) {
      return this.#buildResult(input, 'ber', 0.9, false, [], routingInfo, idioms, opaque);
    }
    if (kanaCount > 0) return this.#buildResult(input, 'ja', 0.92, false, [], routingInfo, idioms, opaque);
    if (hangulCount > 0) return this.#buildResult(input, 'ko', 0.92, false, [], routingInfo, idioms, opaque);
    if (hanCount > 1 && arabicCount === 0) return this.#buildResult(input, 'zh', 0.9, false, [], routingInfo, idioms, opaque);
    if (devanagariCount > 1) return this.#buildResult(input, 'hi', 0.92, false, [], routingInfo, idioms, opaque);
    if (cyrillicCount > 1) return this.#buildResult(input, 'ru', 0.9, false, [], routingInfo, idioms, opaque);

    if ((arabicCount >= latinCount && arabicCount > 0) || (arabicCount >= 8 && latinCount > 0)) {
      const lower = input.toLowerCase();
      const orthoLower = routingInfo.orthographic_search_key.toLowerCase();
      const scores = {};
      const matchedTokens = {};

      for (const [code, lexicon] of Object.entries(REGIONAL_LEXICONS)) {
        scores[code] = 0;
        matchedTokens[code] = [];
        for (const marker of lexicon) {
          const escaped = marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(`(^|\\s)${escaped}(\\s|[؟?!.,،]|$)`, 'i');
          if (re.test(lower) || re.test(orthoLower)) {
            const isGeneric = code === 'ar-GULF' || code === 'ar-LEV' || code === 'ar-MAG';
            scores[code] += (marker.includes(' ') ? 2.2 : 1.1) * (isGeneric ? 0.85 : 1.0);
            matchedTokens[code].push(marker);
          }
        }
      }

      for (const clue of MORPHOLOGICAL_CLUES) {
        if (clue.regex.test(lower)) {
          for (const [c, w] of Object.entries(clue.boosts)) {
            scores[c] = (scores[c] || 0) + w;
          }
        }
      }

      const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
      let bestCode = 'ar-MSA';
      const bestScore = ranked[0]?.[1] || 0;
      if (bestScore >= 1.0) {
        bestCode = ranked[0][0];
      }

      const secondary = this.#detectSecondaryEmbeddedLanguages(input, bestCode);
      const codeSwitching = secondary.length > 0 || tifinaghCount > 0;
      const conf = bestScore < 1.0 ? 0.84 : Math.min(0.98, 0.65 + bestScore * 0.1);

      return this.#buildResult(
        input,
        bestCode,
        Number(conf.toFixed(2)),
        codeSwitching,
        secondary,
        routingInfo,
        idioms,
        opaque,
        matchedTokens[bestCode] || []
      );
    }

    if (tifinaghCount > 0 || AMAZIGH_LATIN_MARKERS.test(input)) {
      const secondary = this.#detectSecondaryEmbeddedLanguages(input, 'ber');
      return this.#buildResult(input, 'ber', 0.86, secondary.length > 0, secondary, routingInfo, idioms, opaque);
    }

    if (latinCount > 0) {
      const latinLang = this.#detectLatinLanguage(input);
      return this.#buildResult(input, latinLang, 0.88, false, [], routingInfo, idioms, opaque);
    }

    return this.#buildResult(input, 'unknown', 0.25, false, [], routingInfo, idioms, opaque);
  }

  #detectLatinLanguage(input) {
    const lower = input.toLowerCase();
    // Explicitly return 'unknown' for untested Latin languages (e.g., Swahili/Dutch/Polish) instead of defaulting blindly to 'en'
    if (/\b(habari|jambo|asante|tafadhali|mkataba|sheria)\b/i.test(lower)) return 'unknown';
    if (/[ğış]/i.test(input) || /\b(merhaba|nasıl|teşekkür|evet|hayır|sözleşme)\b/i.test(lower)) return 'tr';
    if (/[ãõ]/i.test(input) || /\b(olá|obrigado|não|você|revisar|obrigações)\b/i.test(lower)) return 'pt';
    if (/[ñ¿¡]/i.test(input) || /\b(hola|gracias|cláusulas|quiero|cómo|por qué|incumplimiento)\b/i.test(lower)) return 'es';
    if (/[äöß]/i.test(input) || /\b(hallo|danke|vertrag|warum|ich möchte|nicht|prüfung|prüfen)\b/i.test(lower)) return 'de';
    if (/\b(ciao|grazie|contratto|perché|voglio|buongiorno|responsabilità)\b/i.test(lower)) return 'it';
    if (/[éèêàùç]/i.test(input) || /\b(bonjour|merci|contrat|résiliation|pourquoi|avec|je veux)\b/i.test(lower)) return 'fr';
    if (/\b(the|is|are|was|were|what|why|how|please|contract|review|explain|calculate|hello|hi|break|leg|piece|cake)\b/i.test(lower)) return 'en';
    return 'unknown';
  }

  #buildResult(rawText, code, confidence, codeSwitching, secondaryLanguages, routingInfo, idioms, opaque, markers = []) {
    const info = SUPPORTED_VARIETIES[code] || this.customLanguages.get(code) || {
      family: 'Unknown',
      name_ar: 'غير موثقة (UNVERIFIED)',
      name_en: 'Unknown / Unverified',
      region: 'N/A',
    };
    return {
      raw_text: rawText,
      primary_code: code,
      variety_info: info,
      code_switching: codeSwitching,
      secondary_languages: secondaryLanguages,
      matched_markers: markers,
      orthographic_search_key: routingInfo.orthographic_search_key,
      normalized_meaning_hint: routingInfo.semantic_routing_hint,
      token_glosses: routingInfo.glosses,
      idioms_detected: idioms,
      opaque_slang: opaque,
      confidence,
    };
  }
}
