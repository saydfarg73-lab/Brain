# الاعتماديات ومتطلبات التشغيل — DEPENDENCIES.md

تم تصميم نواة العقل (`brain/`, `inference/`, `integration/`, `tests/`) بحيث تعمل على **Android 11 ARM64 / Termux** باستخدام **Node.js القياسي فقط** دون أي اعتماديات خارجية تحتاج تجميع C++ (`node-gyp`)، تفاديًا لأخطاء البناء الشائعة على Termux.

---

## 1. بيئة التشغيل المحلية (Android 11 ARM64 · Termux)

| المكون | الإصدار الموصى به | الترخيص | الغرض |
| :--- | :--- | :--- | :--- |
| **Node.js** | `>= 20.11.0` (LTS) | MIT | تشغيل العقل المعرفي، الخادم، والاختبارات |
| **llama.cpp** | أحدث إصدار مستقر يدعم Qwen3 (`>= b5200`) | MIT | محرك الاستدلال المحلي لملفات GGUF |
| **git / curl / coreutils** | حزم Termux القياسية | GPL / MIT | تنزيل الأوزان وفحص `sha256sum` |

### مكتبات Node.js المدمجة المستخدمة
- `node:fs`, `node:path`, `node:crypto`, `node:http`, `node:https`, `node:child_process`, `node:perf_hooks`

---

## 2. بيئة التدريب الخارجي (External GPU Server Only)

| المكتبة | الإصدار الأدنى | الترخيص | الغرض |
| :--- | :--- | :--- | :--- |
| **Python** | `>= 3.10` | PSF | بيئة تشغيل التدريب |
| **PyTorch** | `>= 2.4.0` (CUDA 12.x) | BSD-3-Clause | الحساب التنسوري على GPU |
| **transformers** | `>= 4.51.0` (لدعم معمارية Qwen3) | Apache-2.0 | تحميل الأوزان والـ Tokenizer |
| **peft** | `>= 0.14.0` | Apache-2.0 | بناء محولات LoRA / QLoRA |
| **trl** | `>= 0.15.0` | Apache-2.0 | مدرب `SFTTrainer` و `DPOTrainer` |
| **bitsandbytes** | `>= 0.45.0` | MIT | التكميم 4-bit NF4 أثناء التدريب |
| **datasets** | `>= 3.2.0` | Apache-2.0 | تحميل ملفات JSONL المنظفة |
| **accelerate** | `>= 1.2.0` | Apache-2.0 | إدارة الذاكرة وتوزيع التدريب |
