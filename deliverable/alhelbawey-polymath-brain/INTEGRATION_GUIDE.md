# دليل التكامل الآمن غير التدميري — INTEGRATION_GUIDE.md

**المستهدف:** دمج وحدة المحاورة الطبيعية (`brain/natural_dialogue_engine.mjs`) ومحرك اللهجات (`brain/dialect_intelligence.mjs`) ومدير السياق (`brain/dialogue_context_manager.mjs`) في منصة **ALHELBAWEY AI SOFTWARE FACTORY – ATYA LEGAL MIND** على **Android 11 ARM64 / Termux**.

---

## 1. قواعد الحماية الإلزامية قبل التشغيل
- **عدم المساس بالنظام الأصلي:** لا تقم بتعديل أو استبدال مجلد الأوزان الحالي (`Qwen3-1.7B`) أو قاعدة الذاكرة الإنتاجية أو المنفذ الرئيسي (`8080`).
- **العمل في بيئة معزولة:** شغّل هذه الحزمة من مجلد مستقل (مثل `~/alhelbawey-brain-canary/`) وعلى منفذ اختبار منفصل (`8089`).

---

## 2. مسار الربط الفعلي مع نموذج `llama.cpp`
1. **تشغيل خادم النموذج على المنفذ المعزول (`8089`):**
   - باستخدام خط الأساس المحفوظ `Qwen3-1.7B`:
     ```bash
     bash inference/termux_llama_server.sh /path/to/Qwen3-1.7B-Q4_K_M.gguf 8089
     ```
   - أو باستخدام المرشح `Qwen3-4B` بعد تنزيله والتحقق من `SHA-256`:
     ```bash
     bash weights/download_weights.sh qwen3-4b
     bash inference/termux_llama_server.sh ./weights/candidates/Qwen3-4B-Q4_K_M.gguf 8089
     ```
2. **تدفق الطلب داخل `brain/index.mjs`:**
   - يستقبل `AlhelbaweyPolymathBrain.processQuery()` رسالة المستخدم.
   - تمر الرسالة أولًا عبر `NaturalDialogueEngine.prepareTurn()` (فهم المقصد، استخلاص اللهجة والخطأ الإملائي، تتبع الموضوع، تفعيل وضع الإنصات أو التصحيح).
   - تُحقن `system_instructions` والسياق المضغوط ضمن ميزانية `8192` token إلى `llama-server` عبر `inference/llama_cpp_adapter.mjs`.
   - يخضع المخرج لفحص الجودة (`Response Quality Control`) وبوابة الصدق (`Safety & Truthfulness`) قبل إرجاعه للمستخدم.

---

## 3. تشغيل الاختبارات الحقيقية على الهاتف (Termux)
بعد تشغيل `llama-server` على المنفذ `8089`:
```bash
LLAMA_SERVER_URL=http://127.0.0.1:8089 node tests/natural_dialogue/run_natural_dialogue_tests.mjs
LLAMA_SERVER_URL=http://127.0.0.1:8089 node tests/dialects/run_dialect_tests.mjs
LLAMA_SERVER_URL=http://127.0.0.1:8089 node tests/multilingual/run_multilingual_tests.mjs
```
ومراجعة المصفوفة الناتجة في `reports/language_dialect_matrix.json`.
في حال وجود أي تراجع أو خطأ، أوقف النسخة التجريبية فورًا عبر:
```bash
bash integration/rollback.sh
```
