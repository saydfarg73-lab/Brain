# ALHELBAWEY POLYMATH BRAIN — ATYA LEGAL MIND

نظام عقل اصطناعي متعدد الطبقات واللغات واللهجات العربية، مصمم ليكون النواة المعرفية والاستدلالية لمنصة **ALHELBAWEY AI SOFTWARE FACTORY – ATYA LEGAL MIND**، مع توافق كامل مع بيئة التشغيل المستهدفة (**Android 11 ARM64 / Termux / Node.js / llama.cpp**).

---

## 1. مبدأ الصدق الهندسي (Engineering Integrity Notice)

هذا التسليم يلتزم التزامًا صارمًا بعدم الادعاء أو التزييف:
- **الأوزان والنماذج**: أوزان النماذج اللغوية (`GGUF`, مثل `Qwen3-1.7B` أو `Qwen3-4B`) ملفات ثنائية ضخمة (1.15–5.0 GB) تُنزل من مصادرها الرسمية الموثقة (`Hugging Face`) وتُفحص بصمتها عبر `weights/verify_weights.mjs` و `SHA256SUMS.txt`. لا يتضمن الأرشيف أوزانًا وهمية أو فارغة.
- **حالة التدريب**: بنية التدريب (`TRAINING_PLAN.md` + `training/prepare_dataset.mjs` + `training/train_qlora_sft.py` + `training/train_dpo.py` + `training/export_lora_gguf.sh`) جاهزة ومكتملة وقابلة للتنفيذ الفعلي على خادم GPU خارجي، لكن **ملفات LoRA المُدرّبة غير مُضمّنة ولم يُنفّذ تدريب GPU فعلي داخل حزمة المصدر هذه**. الحالة مسجلة صراحة في `weights/LORA_ADAPTER_SPEC.json` كـ `NOT_YET_TRAINED_REQUIRES_EXTERNAL_GPU`.
- **الاختبارات**: اختبارات القبول البرمجية (`tests/run_acceptance_tests.mjs`) تعمل فعليًا على الطبقات المعرفية العشر وتقيس الزمن والذاكرة بدقة، بينما اختبارات الاستدلال اللغوي المعتمد على الأوزان (`tests/llama_eval_runner.mjs`) تُشغّل بمجرد ربط خادم `llama.cpp` المحلي، دون أي نتائج مختلقة.

---

## 2. هيكل الحزمة (12 عنصرًا رئيسيًا)

| المسار | الوظيفة |
| :--- | :--- |
| `README.md` | دليل المشروع، التشغيل السريع، وسياسة التكامل الآمن |
| `ARCHITECTURE.md` | الوثيقة الهندسية الشاملة (اختيار النموذج، الحسابات، الطبقات العشر، المخاطر والتكلفة) |
| `MODEL_MANIFEST.json` | سجل النماذج، الإصدارات، التراخيص، أحجام الملفات، ومعادلات ذاكرة السياق |
| `TRAINING_PLAN.md` | خطة التدريب الفعلية (SFT + QLoRA + DPO) وفصلها التام عن RAG والذاكرة |
| `DATASET_MANIFEST.json` | سجل مجموعات البيانات المرخصة للهجات العربية واللغات والمجالات المتخصصة |
| `weights/` | مواصفات الأوزان وLoRA، سكريبت التحقق SHA-256، وسكريبت التنزيل المعزول |
| `brain/` | الطبقات المعرفية العشر بلغة Node.js ESM دون أي اعتماديات C++ ثقيلة |
| `inference/` | طبقة `llama.cpp` وحاسبة ميزانية الـ 8192 token وسجل المحركات القابل للتوسيع |
| `training/` | سكريبتات تنظيف البيانات وكشف التلوث، وتدريب QLoRA/DPO، والتحويل إلى GGUF |
| `tests/` | حزمة اختبارات القبول الإلزامية ومقارنة الأداء قبل وبعد |
| `integration/` | جسر التكامل المعزول (Canary/Sandbox) مع منصة الهلباوي و Atya Legal Mind |
| `DEPENDENCIES.md` | قائمة المكتبات والإصدارات والتراخيص لبيئة Termux وبيئة التدريب |
| `SHA256SUMS.txt` | بصمات SHA-256 الفعلية لكافة الملفات المسلّمة |

---

## 3. التشغيل السريع على Android 11 ARM64 (Termux)

### المتطلبات
- Node.js >= 20.x (`pkg install nodejs-lts`)
- `llama.cpp` مبني لـ ARM64 (`llama-server` و `llama-cli`)
- بقاء نموذجك الحالي `Qwen3-1.7B` في مساره الأصلي دون مساس.

### الخطوات
1. فك الحزمة في مجلد معزول، مثل: `~/alhelbawey-brain-sandbox`
2. التحقق من سلامة الملفات:
   ```bash
   sha256sum -c SHA256SUMS.txt
   ```
3. تشغيل اختبارات القبول للطبقات المعرفية (بدون الحاجة لأوزان أو اتصال إنترنت):
   ```bash
   node tests/run_acceptance_tests.mjs
   ```
4. التحقق من سجل النموذج وميزانية السياق:
   ```bash
   node -e "import('./inference/context_budget.mjs').then(m => console.log(m.estimateMemoryProfile('Qwen3-4B-Q4_K_M', 8192)))"
   ```
5. تجربة التشغيل المعزول مع `llama-server` على منفذ تجريبي (`8089`) دون المساس بالمنفذ الإنتاجي (`8080`):
   ```bash
   bash integration/canary_rollout.sh /path/to/your/Qwen3-1.7B-Q4_K_M.gguf
   ```
6. تقييم النموذج الفعلي عبر `llama.cpp`:
   ```bash
   LLAMA_SERVER_URL=http://127.0.0.1:8089 node tests/llama_eval_runner.mjs
   ```
7. في حال الحاجة للرجوع الفوري:
   ```bash
   bash integration/rollback.sh
   ```
