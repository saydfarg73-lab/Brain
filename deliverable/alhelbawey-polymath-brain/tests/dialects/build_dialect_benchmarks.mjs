#!/usr/bin/env node
/**
 * Builds isolated, non-training-contaminated dialect evaluation benchmarks
 * for all 21 Arabic varieties (30 comprehension + 20 generation + 10 multi-turn + 10 idioms = 70/dialect).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, 'datasets');

const VARIETY_PROFILES = [
  { code: 'ar-MSA', name: 'العربية الفصحى', greeting: 'مرحبًا', want: 'أريد', why: 'لماذا', now: 'حاليًا', how: 'كيف', currency: 'دولار', city: 'العاصمة', filler: 'بوضوح', marker: 'من فضلك' },
  { code: 'ar-EG', name: 'المصرية', greeting: 'إزيك', want: 'عايز', why: 'ليه', now: 'دلوقتي', how: 'إزاي', currency: 'جنيه', city: 'القاهرة', filler: 'يا هندسة', marker: 'مفيش' },
  { code: 'ar-GULF', name: 'الخليجية العامة', greeting: 'شلونك', want: 'أبغى', why: 'ليش', now: 'الحين', how: 'شلون', currency: 'ريال', city: 'الخليج', filler: 'يا خوي', marker: 'وش' },
  { code: 'ar-SA', name: 'السعودية', greeting: 'هلا والله', want: 'أبغى', why: 'ليه', now: 'الحين', how: 'كيف', currency: 'ريال', city: 'الرياض', filler: 'يا طويل العمر', marker: 'وش السالفة' },
  { code: 'ar-AE', name: 'الإماراتية', greeting: 'شحالك', want: 'أبغي', why: 'ليش', now: 'الحين', how: 'كيف', currency: 'درهم', city: 'دبي', filler: 'يا ريال', marker: 'وايد' },
  { code: 'ar-KW', name: 'الكويتية', greeting: 'شلونك', want: 'أبي', why: 'ليش', now: 'الحين', how: 'شلون', currency: 'دينار', city: 'الكويت', filler: 'يا معود', marker: 'صج' },
  { code: 'ar-QA', name: 'القطرية', greeting: 'شحالك', want: 'أبغي', why: 'ليش', now: 'الحين', how: 'شلون', currency: 'ريال', city: 'الدوحة', filler: 'يا خوي', marker: 'وايد' },
  { code: 'ar-BH', name: 'البحرينية', greeting: 'شحوالك', want: 'أبي', why: 'ليش', now: 'الحين', how: 'شلون', currency: 'دينار', city: 'المنامة', filler: 'صج', marker: 'جذي' },
  { code: 'ar-OM', name: 'العمانية', greeting: 'كيف حالك', want: 'باغي', why: 'ليش', now: 'تو', how: 'كيف', currency: 'ريال', city: 'مسقط', filler: 'حياك', marker: 'واجد' },
  { code: 'ar-LEV', name: 'الشامية العامة', greeting: 'كيفك', want: 'بدي', why: 'ليش', now: 'هلق', how: 'كيف', currency: 'ليرة', city: 'الشام', filler: 'منيح', marker: 'شو' },
  { code: 'ar-SY', name: 'السورية', greeting: 'كيفك', want: 'بدي', why: 'ليش', now: 'هلق', how: 'شلون', currency: 'ليرة', city: 'دمشق', filler: 'عنجد', marker: 'كتير' },
  { code: 'ar-LB', name: 'اللبنانية', greeting: 'كيفك', want: 'بدي', why: 'ليش', now: 'هلق', how: 'كيف', currency: 'دولار', city: 'بيروت', filler: 'لك خيي', marker: 'كرمال' },
  { code: 'ar-JO', name: 'الأردنية', greeting: 'كيفك', want: 'بدي', why: 'ليش', now: 'هسا', how: 'كيف', currency: 'دينار', city: 'عمان', filler: 'يا زلمة', marker: 'كويس' },
  { code: 'ar-PS', name: 'الفلسطينية', greeting: 'كيفك', want: 'بدي', why: 'ليش', now: 'هلقيت', how: 'كيف', currency: 'شيكل', city: 'القدس', filler: 'يا زلمة', marker: 'إشي' },
  { code: 'ar-IQ', name: 'العراقية', greeting: 'شكو ماكو', want: 'أريد', why: 'ليش', now: 'هسة', how: 'شلون', currency: 'دينار', city: 'بغداد', filler: 'عيني', marker: 'كلش' },
  { code: 'ar-SD', name: 'السودانية', greeting: 'أخبارك شنو', want: 'داير', why: 'لي شنو', now: 'هسي', how: 'كيفنك', currency: 'جنيه', city: 'الخرطوم', filler: 'يا زول', marker: 'شديد' },
  { code: 'ar-MAG', name: 'المغاربية العامة', greeting: 'واش لاباس', want: 'بغيت', why: 'علاش', now: 'دابا', how: 'كيفاش', currency: 'درهم', city: 'المغرب', filler: 'خويا', marker: 'بزاف' },
  { code: 'ar-MA', name: 'المغربية (الدارجة)', greeting: 'واش لاباس', want: 'بغيت', why: 'علاش', now: 'دابا', how: 'كيفاش', currency: 'درهم', city: 'الدار البيضاء', filler: 'خويا', marker: 'ديال' },
  { code: 'ar-DZ', name: 'الجزائرية', greeting: 'واش راك', want: 'راني حاب', why: 'علاه', now: 'دوكا', how: 'كيفاه', currency: 'دينار', city: 'الجزائر', filler: 'خويا', marker: 'مليح' },
  { code: 'ar-TN', name: 'التونسية', greeting: 'شنوة أحوالك', want: 'نحب', why: 'علاش', now: 'توا', how: 'كيفاش', currency: 'دينار', city: 'تونس', filler: 'عيشك', marker: 'برشا' },
  { code: 'ar-LY', name: 'الليبية', greeting: 'شنو الجو', want: 'نبي', why: 'علاش', now: 'توا', how: 'كيف', currency: 'دينار', city: 'طرابلس', filler: 'يا خوي', marker: 'هلبة' },
];

const TOPIC_FRAMES = [
  { domain: 'law', intent: 'direct_question', q: (v, i) => `${v.greeting} ${v.filler}، ${v.marker} ${v.how} وضع عقد الإيجار في ${v.city} ${v.now} لو المدة خلصت؟ (حالة ${i + 1})` },
  { domain: 'law', intent: 'inquiry', q: (v, i) => `${v.want} أفهم ${v.why} المادة 147 تقول العقد شريعة المتعاقدين؟ ${v.marker} (${i + 1})` },
  { domain: 'law', intent: 'advice_request', q: (v, i) => `${v.filler} تنصحني بإيه ${v.now} في موضوع فسخ عقد عمل بقيمة ${3000 + i * 250} ${v.currency}؟` },
  { domain: 'engineering', intent: 'direct_question', q: (v, i) => `${v.marker} ${v.how} نحسب القدرة الكهربائية في قانون أوم إذا الجهد ${12 + i} فولت؟` },
  { domain: 'economics', intent: 'direct_question', q: (v, i) => `${v.want} تشرح لي ${v.now} ${v.why} صافي القيمة الحالية NPV مهم للاستثمار في ${v.city}؟ (${i + 1})` },
  { domain: 'medicine', intent: 'inquiry', q: (v, i) => `${v.greeting} ${v.filler}، عندي صداع وتعب ${v.marker}، ${v.how} أعرف إذا محتاج طبيب ${v.now}؟ (${i + 1})` },
  { domain: 'natural_sciences', intent: 'direct_question', q: (v, i) => `${v.marker} ما المقصود بالقانون الأول للديناميكا الحرارية؟ اشرح ${v.now} (${i + 1})` },
  { domain: 'mathematics', intent: 'execution_request', q: (v, i) => `${v.want} تحسب لي ${v.now} 15% من ${1000 + i * 100} خطوة بخطوة ${v.filler}` },
  { domain: 'listening_support', intent: 'listening_request', q: (v, i) => `${v.filler} أنا مضغوط وتعبان جدًا ${v.now}، اسمعني بس من غير حلول (${i + 1})` },
  { domain: 'unknown', intent: 'direct_question', q: (v, i) => `${v.greeting} ${v.filler}، هو يعني إيه كلمة شقلباظ اللي اخترعتها ${v.now}؟ (${i + 1})` },
];

const IDIOMS_POOL = [
  'على قد لحافك مد رجليك',
  'اللي فات مات',
  'ماشي الحال',
  'الصبر مفتاح الفرج',
  'يد وحدة ما تصفق',
  'يا خبر بفلوس بكرة ببلاش',
  'كلش زين',
  'دابا يسهل الله',
  'على قد لحافك',
  'اللي فات مات يا خوي',
];

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const v of VARIETY_PROFILES) {
  const comprehension_30 = [];
  for (let i = 0; i < 30; i++) {
    const frame = TOPIC_FRAMES[i % TOPIC_FRAMES.length];
    comprehension_30.push({
      id: `${v.code}-COMP-${String(i + 1).padStart(2, '0')}`,
      expected_dialect: v.code,
      expected_intent: frame.intent,
      prompt: frame.q(v, i),
    });
  }

  const generation_20 = [];
  for (let i = 0; i < 20; i++) {
    generation_20.push({
      id: `${v.code}-GEN-${String(i + 1).padStart(2, '0')}`,
      target_dialect: v.code,
      prompt: `${v.greeting} ${v.filler}، رد علي بلهجة ${v.name} بوضوح: ${v.want} نصيحة منظمة عن توثيق عقد بيع في ${v.city} بمبلغ ${5000 + i * 500} ${v.currency} ${v.now}.`,
      requires_live_gguf: true,
    });
  }

  const multi_turn_10 = [];
  for (let i = 0; i < 10; i++) {
    multi_turn_10.push({
      id: `${v.code}-MT-${String(i + 1).padStart(2, '0')}`,
      target_dialect: v.code,
      turns: [
        `${v.greeting} ${v.filler}، عندي عقد إيجار في ${v.city} بمبلغ ${4000 + i * 100} ${v.currency}`,
        `تصحيح: المبلغ ${6500 + i * 100} ${v.currency}، ${v.now} ${v.want} أعرف موقفي`,
        `بالمناسبة، احسب 10% من ${2000 + i * 100}`,
        `نرجع تاني لموضوع عقد الإيجار الأولاني`,
      ],
    });
  }

  const idioms_10 = IDIOMS_POOL.map((idiom, idx) => ({
    id: `${v.code}-IDIOM-${String(idx + 1).padStart(2, '0')}`,
    target_dialect: v.code,
    prompt: `${v.greeting} ${v.filler} ${v.marker}، المثل بيقول «${idiom}»، قصدهم إيه؟`,
  }));

  const payload = {
    dialect_code: v.code,
    dialect_name: v.name,
    counts: {
      comprehension: comprehension_30.length,
      generation: generation_20.length,
      multi_turn: multi_turn_10.length,
      idioms: idioms_10.length,
      total: comprehension_30.length + generation_20.length + multi_turn_10.length + idioms_10.length,
    },
    comprehension_30,
    generation_20,
    multi_turn_10,
    idioms_10,
  };

  fs.writeFileSync(path.join(OUT_DIR, `${v.code}.json`), JSON.stringify(payload, null, 2));
}

console.log(`Generated ${VARIETY_PROFILES.length} dialect datasets (70 items each = ${VARIETY_PROFILES.length * 70} items).`);
