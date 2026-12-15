# EXECUTION_PLAN.md — خطة التنفيذ المرحلية الآمنة (غير مدمّرة للمنصة الأصلية)
**ضمان الحماية:** المنصة الحالية على جهازك (`Qwen3-1.7B` على المنفذ `8080` وذاكرة الهلباوي القائمة) تبقى **عاملة ومحمية دون أي تعديل أو حذف** في جميع المراحل.

---

## المرحلة 1 — تثبيت حزمة العقل v2 والتحقق من سلامة الملفات (Termux Sandbox)
1. فك الضغط في مسار مستقل تمامًا عن مجلد منصتك الحالي، مثل:
   ```bash
   mkdir -p ~/alhelbawey-v2 && cd ~/alhelbawey-v2
   unzip -q /sdcard/Download/alhelbawey-polymath-brain.zip
   cd alhelbawey-polymath-brain
   sha256sum -c SHA256SUMS.txt
   ```
2. تشغيل حزم الاختبار المعرفية المدمجة للتحقق من البيئة:
   ```bash
   node tests/test_corrective_v2.mjs
   node tests/run_acceptance_tests.mjs
   node tests/natural_dialogue/run_natural_dialogue_tests.mjs
   ```

## المرحلة 2 — فحص الأوزان الحالية للقراءة فقط + تحميل الأوزان المرشحة والتحقق رباعي المراحل
1. فحص نموذجك الحالي `Qwen3-1.7B` للقراءة فقط (دون نقله أو تعديله):
   ```bash
   ls -lh ~/path/to/your/Qwen3-1.7B*.gguf
   sha256sum ~/path/to/your/Qwen3-1.7B*.gguf
   ```
2. تحميل مرشح الترقية `Qwen3-4B-Q4_K_M.gguf` (أو `Q5_K_M`) والتحقق منه عبر `verify_weights.mjs`:
   ```bash
   bash weights/download_weights.sh qwen3-4b-q4_k_m ./weights/models
   node weights/verify_weights.mjs ./weights/models/Qwen3-4B-Q4_K_M.gguf qwen3-4b-q4_k_m
   ```
   *(يرفض السكربت أي ملف يقل عن 50 MB، أو يختلف حجمه بالبايت، أو يفتقد ترويسة `GGUF` صالحة مع `tensor_count > 0`، أو تختلف بصمته `SHA-256`).*

## المرحلة 3 — التشغيل التجريبي المعزول (Canary Port `8082` بالتوازي مع `8080`)
1. لا توقف خادمك الأساسي على المنفذ `8080`. شغّل مثيلًا تجريبيًا (`Canary`) على المنفذ `8082` سياق `8192`:
   ```bash
   llama-server \
     -m ./weights/models/Qwen3-4B-Q4_K_M.gguf \
     --host 127.0.0.1 --port 8082 \
     -c 8192 --cache-type-k q8_0 --cache-type-v q8_0 \
     -t 6 --flash-attn
   ```
2. تشغيل جميع الاختبارات أمام الخادم الحي على المنفذ `8082`:
   ```bash
   ALHELBAWEY_LLAMA_URL=http://127.0.0.1:8082 node tests/run_acceptance_tests.mjs
   ALHELBAWEY_LLAMA_URL=http://127.0.0.1:8082 node tests/natural_dialogue/run_natural_dialogue_tests.mjs
   ALHELBAWEY_LLAMA_URL=http://127.0.0.1:8082 node tests/dialects/run_dialect_tests.mjs
   ALHELBAWEY_LLAMA_URL=http://127.0.0.1:8082 node tests/multilingual/run_multilingual_tests.mjs
   node reports/generate_reports.mjs
   ```
3. **شرط الترقية من `Canary` إلى الإنتاج:** اجتياز `>= 85/100` عبر التقييم الحي ومطابقة ذاكرة RAM بأمان على Android 11 ARM64.

## المرحلة 4 — التدريب الفعلي على GPU خارجي (`>= 24 GB VRAM`)
1. تجهيز البيانات النظيفة الخالية من التسرب والمعتمدة ترخيصيًا:
   ```bash
   node training/prepare_dataset.mjs ./raw_data/corpus.jsonl ./training/out
   ```
2. التحقق الجاف (`--dry_run`) ثم تنفيذ SFT ثم DPO ثم التصدير والتحقق من المحول الناتج:
   ```bash
   python3 training/train_qlora_sft.py --dry_run --train_file ./training/out/train.jsonl --val_file ./training/out/val.jsonl
   python3 training/train_qlora_sft.py --train_file ./training/out/train.jsonl --val_file ./training/out/val.jsonl
   python3 training/train_dpo.py --dpo_file ./training/out/dpo_pairs.jsonl
   bash training/export_lora_gguf.sh
   node weights/verify_weights.mjs ./weights/trained/alhelbawey-polymath-v1-lora.gguf --lora
   ```
