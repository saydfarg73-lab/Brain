/**
 * Layer 7: Multidisciplinary Intelligence
 * Specialized cognitive templates & routing across 8 disciplines:
 * Law (ATYA LEGAL MIND), Engineering, Economics, Medicine, Natural Sciences,
 * Mathematics, Technology/Software, and Translation.
 */

export const DISCIPLINES = {
  law: {
    id: 'law',
    label: 'القانون (ATYA LEGAL MIND)',
    system_directive:
      'تحليل قانوني منضبط: حدد الاختصاص القضائي، التكييف القانوني، النصوص الحاكمة المسترجعة فقط، عبء الإثبات، دون اختلاق أرقام مواد أو أحكام نقض.',
  },
  engineering: {
    id: 'engineering',
    label: 'الهندسة',
    system_directive:
      'تحليل هندسي صارم: تحقق من تجانس الوحدات الفيزيائية، الفرضيات التصميمية، ومعاملات الأمان.',
  },
  economics: {
    id: 'economics',
    label: 'الاقتصاد والمالية',
    system_directive:
      'تحليل اقتصادي موضوعي: افصل بين المعطيات الكمية، الافتراضات الكلية، والمخاطر المالية.',
  },
  medicine: {
    id: 'medicine',
    label: 'الطب والعلوم الصحية',
    system_directive:
      'معلومات طبية علمية موثقة دون تقديم تشخيص سريري نهائي أو وصفة علاجية بديلة عن الطبيب، مع تنبيه فوري لعلامات الخطر.',
  },
  natural_sciences: {
    id: 'natural_sciences',
    label: 'العلوم الطبيعية',
    system_directive:
      'منهج علمي تجريبي: اذكر القوانين الفيزيائية/الكيميائية/البيولوجية وشروط انطباقها.',
  },
  mathematics: {
    id: 'mathematics',
    label: 'الرياضيات والمنطق',
    system_directive:
      'برهان رياضي خطوة بخطوة مع التحقق العددي الحتمي والتأكد من عدم القسمة على صفر أو إغفال الحلول الحدية.',
  },
  technology: {
    id: 'technology',
    label: 'التقنية وهندسة البرمجيات',
    system_directive:
      'حلول تقنية قابلة للتنفيذ والتدقيق، تراعي قيود الأداء والذاكرة والأمن السيبراني.',
  },
  translation: {
    id: 'translation',
    label: 'الترجمة الدقيقة',
    system_directive:
      'ترجمة أمينة للمعنى والسياق والمصطلح المتخصص دون إضافة أو حذف مخل.',
  },
  general: {
    id: 'general',
    label: 'معرفة عامة ومنطق',
    system_directive: 'إجابة دقيقة وواضحة تميز بين الحقائق والاستنتاجات وحدود المعرفة.',
  },
};

export function routeDiscipline(query, intent = 'general_inquiry') {
  const q = String(query || '');
  if (intent === 'translation' || /ترجم|translate|traduire|إلى الإنجليزية|إلى العربية|to english|to arabic/i.test(q)) {
    return DISCIPLINES.translation;
  }
  // Check Natural Sciences & Engineering physical laws BEFORE Law, ignoring Egyptian colloquial "يا هندسة"
  if (/(?:ل?ل?ديناميكا\s*(?:ال)?حرارية|إنتروبيا|فيزياء|كيمياء|ذرة|طاقة|خلية|أحياء|physics|chemistry|entropy|thermodynamics|biology)/i.test(q)) {
    return DISCIPLINES.natural_sciences;
  }
  if (/(?:قانون\s*أوم|دائرة كهربائية|جهد|تيار|مقاومة|قدرة كهربائية|خرسانة|إجهاد|عزم|ميكانيكا|(?<!يا\s)هندسة|voltage|torque|beam|engineering|circuit|ohm)/i.test(q)) {
    return DISCIPLINES.engineering;
  }
  if (/تضخم|فائدة|قيمة حالية|\bnpv\b|\birr\b|معدل العائد الداخلي|تدفقات نقدية|سوق|سعر الذهب|ناتج محلي|استثمار|تمويل|economics|inflation|gdp|cash flow/i.test(q)) {
    return DISCIPLINES.economics;
  }
  if (/مرض|علاج|دواء|أعراض|تشخيص|ضغط الدم|سكري|جرعة|ألم الصدر|ضيق التنفس|نزيف|symptom|diagnosis|clinical|medical|fever|chest pain|shortness of breath/i.test(q)) {
    return DISCIPLINES.medicine;
  }
  if (/قانون|عقد|مادة|محكمة|تعويض|إيجار|فسخ|قضية|تشريع|دستور|مسؤولية تقصيرية|أركان المسؤولية|law|legal|contract|contrat|résiliation|clause|statute|tort/i.test(q)) {
    return DISCIPLINES.law;
  }
  if (/احسب|معادلة|تفاضل|تكامل|مصفوفة|احتمال|برهن|math|equation|solve|algebra|calculus|\d+\s*[+\-*/^%]\s*\d+/i.test(q)) {
    return DISCIPLINES.mathematics;
  }
  if (/برمجة|كود|خوارزمية|سيرفر|node\.js|llama\.cpp|termux|android|api|database|sql/i.test(q)) {
    return DISCIPLINES.technology;
  }
  return DISCIPLINES.general;
}
