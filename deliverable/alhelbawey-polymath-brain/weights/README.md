# مجلد الأوزان — `weights/`

## تنبيه النزاهة الهندسية
- **لا يتضمن هذا المجلد ملفات `.gguf` أو `.safetensors` وهمية أو فارغة.**
- الأوزان الحقيقية لـ `Qwen3-1.7B-Q4_K_M.gguf` (~1.15 GB) و `Qwen3-4B-Q4_K_M.gguf` (~2.50 GB) تُسحب من مستودع `Hugging Face` الرسمي عبر `download_weights.sh` داخل مجلد معزول (`weights/candidates/`) دون المساس بملفك الأصلي لـ `Qwen3-1.7B`.
- بعد التنزيل، شغّل `node weights/verify_weights.mjs <path-to-gguf>` للتحقق الفعلي من بصمة `SHA-256` وحجم الملف وسلامة الترويسة السحرية (`GGUF`).
- حالة محول `LoRA` مسجلة بوضوح في `LORA_ADAPTER_SPEC.json` على أنها **`NOT_YET_TRAINED_REQUIRES_EXTERNAL_GPU`** حتى يتم تنفيذ خطة التدريب فعليًا.
