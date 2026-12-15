# DESIGN_SPEC.md — التصميم الهندسي التصحيحي (v2)
**المشروع:** ALHELBAWEY POLYMATH BRAIN – ATYA LEGAL MIND  
**المبدأ الحاكم:** الصدق الهندسي المطلق، فصل الطبقات، عدم تدمير المعنى، والحفاظ الكامل على المنصة الأصلية.

---

## 1. فصل الطبقات الصارم (Strict Layer Separation)
تمت إعادة بناء النظام ليفصل بوضوح بين أربع طبقات مستقلة لا يُنسب فيها عمل طبقة إلى أخرى:

1. **طبقة النموذج الأساسي والأوزان (Base Model & GGUF Inference Layer)**
   - **الأوزان الموصى بها والمرجعية الموثقة من Hugging Face API:**
     - **الأوزان الحالية المحفوظة (لا تُمس):** `Qwen3-1.7B` (`Qwen/Qwen3-1.7B-GGUF`، المراجعة `90862c4b9d2787eaed51d12237eafdfe7c5f6077`، الترخيص `Apache-2.0`). الملف الرسمي في المستودع هو `Qwen3-1.7B-Q8_0.gguf` بحجم `1,834,426,016` بايت وبصمة `061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a` (مع فحص نسخة المستخدم المحلية على Termux للقراءة فقط دون افتراض مسبق للتكميم أو استبدالها).
     - **مرشح الترقية للهاتف (ARM64 Canary):** `Qwen/Qwen3-4B-GGUF` (المراجعة `bc640142c66e1fdd12af0bd68f40445458f3869b`، الترخيص `Apache-2.0`):
       - `Qwen3-4B-Q4_K_M.gguf`: `2,497,280,256` بايت، SHA-256: `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5`
       - `Qwen3-4B-Q5_K_M.gguf`: `2,889,513,184` بايت، SHA-256: `aca596860e8cb40af6539e3f2ea40df305f42515deac56d49c08d39a02e6533f`
     - **مرشح الخادم الخارجي (External Server):** `Qwen/Qwen3-8B-GGUF` (المراجعة `7c41481f57cb95916b40956ab2f0b139b296d974`، الترخيص `Apache-2.0`):
       - `Qwen3-8B-Q4_K_M.gguf`: `5,027,783,488` بايت، SHA-256: `d98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785`
   - **بوابة التحقق رباعية المراحل (`weights/verify_weights.mjs`):**
     1. مطابقة المستودع والمراجعة في `weights/WEIGHTS_MANIFEST.json`.
     2. التحقق من الحجم بالبايت (`>= 50 MB` للملف الأساسي، `>= 256 KB` لمحول LoRA) ومطابقة الحجم الدقيق.
     3. قراءة ترويسة ملف GGUF الثنائية والتحقق من `magic === 'GGUF'` وإصدار `2..10` و`tensor_count > 0`.
     4. حساب البصمة المتدفقة `SHA-256` ومطابقتها مع القيمة المرجعية.

2. **طبقة الفهم اللغوي واللّهجات غير المدمّرة (`brain/dialect_intelligence.mjs`, `brain/language_core.mjs`)**
   - **المبدأ:** فصل `raw_text` غير القابل للتعديل عن `orthographic_search_key` (تطبيع إملائي للبحث فقط: إزالة التشكيل والمد وتوحيد الهمزات).
   - **إزالة التحويلات الخطرة:** تم حذف أي استبدال شامل يغيّر المعنى مثل تحويل `ف ` إلى `في ` أو `أي/إيه` إلى `ما` (مما كان يفسد كلمات مثل `"ملف جديد"` أو `"أي عقد"`).
   - **الكشف الهجين:** يعتمد على `Unicode Script` + السوابق واللواحق الصرفية (`ما...ش`, `عم ي...`, `گ/چ`, `ك... بزاف`) + معجم حدود الكلمات الموزون + هامش الثقة، مع إرجاع `dialect` الفرعي (مثل `ar-SA`, `ar-SY`, `ar-MA`) و`dialect_group` الكلي (`ar-GULF`, `ar-LEV`, `ar-MAG`)، وإضافة تلميحات معجمية للقراءة فقط عبر `WORD_BOUNDARY_GLOSSES`.

3. **طبقة الاستدلال متعدد المراحل والمجالات الثمانية (`brain/reasoning_engine.mjs`, `brain/multidisciplinary.mjs`)**
   - تغطي المجالات الثمانية: `law`, `engineering`, `economics`, `medicine`, `natural_sciences`, `mathematics`, `technology`, `translation`.
   - تعمل عبر **5 مراحل صريحة**:
     1. تفكيك المسألة (`Problem Decomposition`).
     2. الفرضيات والقيود التشريعية/الفيزيائية (`Assumptions & Constraints`).
     3. المحركات الحتمية والتدقيق الكمي (`Deterministic Domain Verifiers`): حساب رياضي خطوة بخطوة (معادلات خطية وتربيعية ونسب وتعبير حسابي)، قانون أوم والقدرة بالوحدات الدولية، القيمة المستقبلية والعائد الاقتصادي، الديناميكا الحرارية `ΔU = Q - W`، فرز العلامات الطبية الحمراء، قيود الاختصاص القانوني، وتقدير ذاكرة ARM64 لسياق `8192`.
     4. تحليل المخاطر والفجوات المعرفية (`Failure-Mode & Epistemic Gap Analysis`).
     5. التوليف المقيّد بالحقائق (`Grounded Synthesis`) قبل دمج مخرجات التوليد اللغوي.

4. **قاعدة المعرفة الموثقة (`brain/knowledge_retrieval.mjs`)**
   - تفصل صراحةً بين:
     - **`PRIMARY_TEXT`:** النصوص القانونية والعلمية الرسمية حرفيًا مع حقول (`authority`, `document_ref`, `jurisdiction`, `version`, `effective_date`, `license`, `content_sha256`).
     - **`COMMENTARY`:** الشروح الفقهية والهندسية المرتبطة معرفيًا بـ `parent_primary_ids` وإصدارها وبصمتها.
   - في `brain/index.mjs` تُعرض النصوص الأصلية والشروح في أقسام منفصلة وواضحة حتى لا يُخلط الشرح بالنص الملزم.

5. **بوابة بيانات التدريب والتجهيز (`training/prepare_dataset.mjs`, `training/train_qlora_sft.py`, `training/train_dpo.py`)**
   - فحص إلزامي لقائمة التراخيص البيضاء (`ALLOWED_LICENSES`) ووجود `source` صريح.
   - تقسيم عنقودي (`cluster_id` Group-Aware Split) يمنع تسرب الصيغ المتقاربة بين `train / val / test` مع فحص تلويث مقابل `tests/test_cases.json` و`tests/natural_dialogue/scenarios.json` و`tests/dialects/out_of_sample_suite.json`.
   - دعم `--dry_run` في سكريبتات Python للتحقق من المخطط دون ادعاء تشغيل تدريب على GPU.
