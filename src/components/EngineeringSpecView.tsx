import { useEffect, useState } from 'react';
import type { OverviewPayload } from '../types';

interface MemoryEstimate {
  model: string;
  context_tokens: number;
  weights_gb: number;
  kv_cache_fp16_mb: number;
  kv_cache_q8_0_mb: number;
  estimated_total_ram_gb_with_q8_kv: number;
  android_11_arm64_safe: boolean;
}

const DIALECT_SUPPORT_ROWS = [
  { name: 'العربية الفصحى (MSA)', code: 'ar-MSA', tier: 'NLU_ROUTING_ONLY', scope: 'استدلال قانوني وهندسي ومقارنة وبناء جمل منضبطة', evalNote: 'NLU متحقق · التوليد الحر UNVERIFIED بانتظار GGUF' },
  { name: 'اللهجة المصرية', code: 'ar-EG', tier: 'NLU_ROUTING_ONLY', scope: 'فهم المفردات القانونية واليومية (عايز، دلوقتي، مفيش، إزاي)', evalNote: 'NLU متحقق · التوليد الحر UNVERIFIED بانتظار GGUF' },
  { name: 'اللهجة الخليجية', code: 'ar-GULF', tier: 'NLU_ROUTING_ONLY', scope: 'فهم المفردات (شلونك، أبغى، الحين، وش)', evalNote: 'NLU متحقق · يحتاج QLoRA للتوليد الطبيعي' },
  { name: 'اللهجة الشامية', code: 'ar-LEV', tier: 'NLU_ROUTING_ONLY', scope: 'فهم المفردات (كيفك، شو، بدي، هلق، منيح)', evalNote: 'NLU متحقق · يحتاج QLoRA للتوليد الطبيعي' },
  { name: 'اللهجة العراقية', code: 'ar-IQ', tier: 'NLU_ROUTING_ONLY', scope: 'فهم المفردات (شكو ماكو، شنو، هسة، كلش)', evalNote: 'NLU متحقق · يحتاج QLoRA للتوليد الطبيعي' },
  { name: 'اللهجة السودانية', code: 'ar-SD', tier: 'NLU_ROUTING_ONLY', scope: 'فهم المفردات (زول، داير، شنو، هسي)', evalNote: 'NLU متحقق · الترقية مشروطة باجتياز اختبارات LoRA' },
  { name: 'المغاربية والأمازيغية (تيفيناغ/لاتيني)', code: 'ar-MA / ber', tier: 'NLU_ROUTING_ONLY', scope: 'تبديل شفرة رباعي (دارجة + أمازيغية ⵜⴰⵎⴰⵣⵉⵖⵜ + فرنسية + إنجليزية)', evalNote: 'NLU وكشف رباعي متحقق · التوليد الحر UNVERIFIED' },
  { name: 'الإنجليزية والفرنسية والألمانية والإسبانية والتركية', code: 'en/fr/de/es/tr', tier: 'NLU_ROUTING_ONLY', scope: 'فهم وتصنيف لغوي؛ اللغة المجهولة ترجع unknown لا en', evalNote: 'كشف لغوي متحقق · الترجمة UNVERIFIED بدون GGUF' },
  { name: 'لغات غير مختبرة (مثل السواحيلية)', code: 'unknown', tier: 'UNVERIFIED', scope: 'الرفض الصريح للادعاء وإرجاع unknown دون تخمين', evalNote: 'محمي ببوابة الصدق المعرفي' },
];

const TEN_LAYERS = [
  { idx: '01', name: 'Language Core', file: 'brain/language_core.mjs', role: 'اكتشاف اللغة واللهجات (بما فيها الأمازيغية) مع التمييز الصارم بين التوجيه والإتقان UNVERIFIED' },
  { idx: '02', name: 'Reasoning Engine', file: 'brain/reasoning_engine.mjs', role: 'استدلال تنفيذي بـ 5 مراحل مترابطة + تدقيق بعدي فعلي Stage 5 + محركات حتمية للاقتصاد والرياضيات والهندسة والقانون' },
  { idx: '03', name: 'Dialogue Intelligence', file: 'brain/dialogue_context_manager.mjs', role: 'تتبع المقصد وتصحيح السياق بدقة وعزل الخانات لكل موضوع ورفض الرد الفارغ في بوابة الجودة' },
  { idx: '04', name: 'Long-Term Memory', file: 'brain/long_term_memory.mjs', role: 'فصل الجلسة عن الذاكرة الدائمة ووسم أقوال المستخدم بـ USER_ASSERTED_UNVERIFIED وسجل التعارضات' },
  { idx: '05', name: 'Knowledge Retrieval', file: 'brain/knowledge_retrieval.mjs', role: 'فصل PRIMARY_TEXT عن COMMENTARY (مثل المادة 163) وفحص SHA-256 مستقل ومنع التضخم في الاسترجاع' },
  { idx: '06', name: 'Learning & Training Engine', file: 'brain/learning_engine.mjs', role: 'تجميع تصحيحات DPO وتجهيز بيانات التدريب ببصمات Provenance ورفض التسرب وإعادة الصياغة' },
  { idx: '07', name: 'Multidisciplinary Intelligence', file: 'brain/multidisciplinary.mjs', role: '8 وحدات تخصصية تشمل الترجمة والفرز الطبي غير التشخيصي والتحقق القانوني المقيد بالاختصاص' },
  { idx: '08', name: 'Safety & Truthfulness', file: 'brain/safety_truthfulness.mjs', role: 'كشف المراجع غير المتحققة والإنذار الطبي الطارئ ورفض ادعاء التأكيد عند غياب الدليل' },
  { idx: '09', name: 'Model & Weights Manager', file: 'brain/model_manager.mjs', role: 'حماية Qwen3-1.7B، والتحقق السلبي رباعي المراحل للأوزان، والاحتفاظ بنسخة .rollback_snapshot' },
  { idx: '10', name: 'Inference Engine', file: 'inference/llama_cpp_adapter.mjs', role: 'ربط llama.cpp وحساب ميزانية KV Cache حسب النموذج والعتاد مع رفض النماذج المجهولة' },
];

export function EngineeringSpecView({ overview }: { overview: OverviewPayload }) {
  const [selectedModel, setSelectedModel] = useState('Qwen3-4B-Q4_K_M');
  const [ctxSize, setCtxSize] = useState(8192);
  const [estimate, setEstimate] = useState<MemoryEstimate | null>(null);

  useEffect(() => {
    fetch(`/api/memory-estimate?model=${encodeURIComponent(selectedModel)}&ctx=${ctxSize}`)
      .then((r) => r.json())
      .then(setEstimate)
      .catch(() => {});
  }, [selectedModel, ctxSize]);

  return (
    <div className="space-y-10">
      {/* Hero Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 md:p-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-medium text-slate-500">
              الوثيقة الهندسية المرجعية · ALHELBAWEY AI SOFTWARE FACTORY · ATYA LEGAL MIND
            </p>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight" style={{ textWrap: 'balance' }}>
              بناء العقل الاصطناعي متعدد اللغات واللهجات — بنية فعلية بـ 10 طبقات وأوزان GGUF موثقة
            </h1>
            <p className="text-sm md:text-base text-slate-600 leading-relaxed">
              هذا النظام ليس روبوت دردشة سطحيًا أو صفحة HTML معزولة؛ بل حزمة هندسية متكاملة مكتوبة بـ Node.js القياسي
              (دون اعتماديات C++ ثقيلة) لتعمل على <span className="font-mono text-slate-800">Android 11 ARM64 / Termux</span>{' '}
              متكاملة مع <span className="font-mono text-slate-800">llama.cpp</span>، مع الحفاظ التام على نموذجك الحالي{' '}
              <span className="font-mono text-slate-800">Qwen3-1.7B</span> دون حذف أو تعديل.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4 shrink-0 border-t lg:border-t-0 lg:border-r border-slate-200 pt-4 lg:pt-0 lg:pr-6">
            <div>
              <div className="text-xs text-slate-500">المرشح الأساسي للهاتف</div>
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">Qwen3-4B</div>
              <div className="text-xs text-slate-500">Apache-2.0 · ~2.50 GB</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">سياق التشغيل المستهدف</div>
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">8192 tok</div>
              <div className="text-xs text-slate-500">KV Cache: Q8_0</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">حالة الأوزان والتدريب</div>
              <div className="text-sm font-semibold text-amber-700">بانتظار GPU خارجي</div>
              <div className="text-xs text-slate-500">صدق هندسي 100%</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">التشغيل المحلي</div>
              <div className="text-sm font-semibold text-emerald-700">0$ / بلا API مدفوع</div>
              <div className="text-xs text-slate-500">{overview.files.length} ملفًا موثقًا</div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1 & 2: Base Model Choice + Interactive ARM64 Memory Calculator */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">01. اختيار النموذج الأساسي وحجم الأوزان الحقيقي</h2>
            <p className="text-sm text-slate-600">
              اعتماد عائلة <span className="font-mono">Qwen3</span> بترخيص <span className="font-mono">Apache-2.0</span> يضمن
              توافقًا تجاريًا كاملًا، وكفاءة عالية في الترميز العربي، ومسار ترقية متدرج من 1.7B إلى 4B على الهاتف أو 8B على الخادم.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pl-3 font-medium">النموذج</th>
                  <th className="py-2.5 px-3 font-medium">الدور</th>
                  <th className="py-2.5 px-3 font-medium">حجم GGUF</th>
                  <th className="py-2.5 px-3 font-medium">الترخيص</th>
                  <th className="py-2.5 pr-3 font-medium text-left">RAM عند 8192</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.modelManifest.models.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-3 pl-3 font-mono font-medium text-slate-900 whitespace-nowrap">{m.name}</td>
                    <td className="py-3 px-3 text-xs text-slate-600">
                      {m.protected_do_not_delete ? 'خط الأساس المحفوظ (لا يُحذف)' : m.id.includes('4b') ? 'المرشح الأساسي للهاتف' : 'مرشح الخادم الخارجي'}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">{m.approx_size_human}</td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600">{m.license}</td>
                    <td className="py-3 pr-3 font-mono tabular-nums text-left text-slate-900 whitespace-nowrap">
                      ~{m.estimated_total_ram_gb_q8_0} GB
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">02. حاسبة ذاكرة Android 11 ARM64 وتوسعة السياق</h2>
            <p className="text-sm text-slate-600">
              قياس استهلاك KV Cache الفعلي لتفادي إنهاء العملية بواسطة Android <span className="font-mono">lmkd</span>.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600">ملف النموذج</span>
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800"
              >
                <option value="Qwen3-1.7B-Q4_K_M">Qwen3-1.7B-Q4_K_M</option>
                <option value="Qwen3-4B-Q4_K_M">Qwen3-4B-Q4_K_M</option>
                <option value="Qwen3-8B-Q4_K_M">Qwen3-8B-Q4_K_M</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600">طول السياق (Tokens)</span>
              <select
                value={ctxSize}
                onChange={(e) => setCtxSize(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800"
              >
                <option value={4096}>4096</option>
                <option value={8192}>8192 (الهدف الأساسي)</option>
                <option value={16384}>16384 (توسعة)</option>
                <option value={32768}>32768 (حد أصلي)</option>
              </select>
            </label>
          </div>

          {estimate && (
            <div className="border-t border-slate-200 pt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">حجم الأوزان (Q4_K_M)</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">{estimate.weights_gb} GB</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">KV Cache (FP16 القياسي)</span>
                <span className="font-mono tabular-nums text-slate-700">{estimate.kv_cache_fp16_mb} MB</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">KV Cache (Q8_0 الموصى به)</span>
                <span className="font-mono tabular-nums font-medium text-blue-800">{estimate.kv_cache_q8_0_mb} MB</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <span className="font-medium text-slate-900">إجمالي RAM التقديري على الهاتف</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">{estimate.estimated_total_ram_gb_with_q8_kv} GB</span>
              </div>
              <div className={`text-xs font-medium pt-1 ${estimate.android_11_arm64_safe ? 'text-emerald-700' : 'text-red-700'}`}>
                {estimate.android_11_arm64_safe
                  ? 'الحالة: آمن نسبيًا على أجهزة Android 11 ذات 6–8 GB RAM مع تفعيل Q8_0 KV'
                  : 'تحذير: يتجاوز الحد الآمن للهواتف المتوسطة؛ يُنصح بتشغيله على خادم خارجي'}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 3 & 4: Local vs External + Dialects Matrix */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">03. الفصل بين التشغيل المحلي والتدريب الخارجي</h2>
          <div className="space-y-3 text-sm text-slate-700">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="font-semibold text-slate-900">ما ينفذ محليًا على Android 11 Termux</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                الاستدلال عبر llama.cpp، تحميل محولات LoRA الجاهزة، الطبقات المعرفية العشر، استرجاع المعرفة RAG، إدارة الذاكرة طويلة الأمد، تنظيف البيانات النصية، والتقاط أزواج تصحيح DPO.
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="font-semibold text-slate-900">ما يتطلب خادم GPU خارجي (VRAM ≥ 24 GB)</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                حساب التدرجات لتدريب QLoRA SFT (rank 16) ومواءمة DPO لـ Qwen3-4B ثم التصدير إلى GGUF. التكلفة المتوقعة لمرة واحدة: 12–45 دولارًا على L4 أو A100، مع بقاء التشغيل اليومي مجانيًا بالكامل.
              </p>
            </div>
          </div>

          <h3 className="text-base font-bold text-slate-900 pt-2">06. مراحل التنفيذ والمخاطر والتراخيص</h3>
          <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <li>• <span className="font-semibold text-slate-800">المراحل:</span> تدقيق الأساس ← بناء العقل (مكتمل) ← تنظيف البيانات ← تدريب GPU خارجي ← اختبار Canary على منفذ 8089 ← الاعتماد أو التراجع الفوري.</li>
            <li>• <span className="font-semibold text-slate-800">مخاطر تقنية:</span> إنهاء Android lmkd، وتداخل الفرنسية/الأمازيغية في المغاربية، واختلاق أرقام المواد القانونية (تُعالج ببوابة السلامة والـ DPO).</li>
            <li>• <span className="font-semibold text-slate-800">التراخيص:</span> Apache-2.0 للنماذج، MIT لـ llama.cpp، وحظر أي بيانات تدريب غير مرخصة.</li>
          </ul>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">04. مصفوفة اللغات واللهجات ومستوى الدعم الفعلي</h2>
            <p className="text-sm text-slate-600">
              يتم الفصل بين قدرة طبقة اكتشاف اللغة والتوجيه (جاهزة ومختبرة) وقدرة التوليد الحر المعتمدة على اجتياز اختبارات الأوزان.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pl-3 font-medium">اللغة / اللهجة</th>
                  <th className="py-2 px-3 font-medium">الرمز</th>
                  <th className="py-2 px-3 font-medium">المستوى</th>
                  <th className="py-2 pr-3 font-medium">حالة التحقق الصادقة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {DIALECT_SUPPORT_ROWS.map((row) => (
                  <tr key={row.code} className="hover:bg-slate-50">
                    <td className="py-2.5 pl-3 font-medium text-slate-900">{row.name}</td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-600">{row.code}</td>
                    <td className="py-2.5 px-3 font-mono text-xs text-blue-800 whitespace-nowrap">{row.tier}</td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">{row.evalNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 5: 10-Layer Architecture Map */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">05. المعمارية الكاملة للعقل ذي الطبقات العشر</h2>
          <p className="text-sm text-slate-600">
            كل طبقة منفذة فعليًا في ملف مستقل داخل <span className="font-mono">brain/</span> و <span className="font-mono">inference/</span> ومربوطة عبر المنسق الموحد <span className="font-mono">brain/index.mjs</span>.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          {TEN_LAYERS.map((layer) => (
            <div key={layer.idx} className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between gap-2">
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-blue-800 font-semibold">{layer.idx}. {layer.name}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{layer.role}</p>
              </div>
              <div className="text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-200 truncate" dir="ltr">
                {layer.file}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
