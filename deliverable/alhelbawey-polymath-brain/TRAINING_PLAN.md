# خطة التدريب الفعلية على GPU خارجي — TRAINING_PLAN.md (الإصدار v2)

> **تصريح صدق إلزامي:** هذه السكربتات ومواصفات البيانات تمثل **بنية إعداد وتنفيذ جاهزة فقط** ولم تُنفَّذ في البيئة السحابية. **حالة التدريب الحالية: `NOT_EXECUTED`**.

## 1. الفصل الصارم بين الطبقات
- **تدريب الأوزان (SFT / QLoRA / DPO):** يُنفذ فقط على خادم GPU خارجي لإنتاج محول `LoRA` حقيقي وبصمته `SHA-256`.
- **قاعدة المعرفة الموثقة (`brain/knowledge_retrieval.mjs`):** تفصل `PRIMARY_TEXT` (المواد والنصوص الرسمية بإصدارها وبصمتها) عن `COMMENTARY` (الشروح)، وليست تدريبًا للأوزان.
- **المعجم والتوجيه اللغوي (`brain/dialect_intelligence.mjs`):** تصنيف غير مدمّر للمعنى، وليس عقلًا مدربًا بحد ذاته.

---

## 2. بوابة بيانات التدريب ومنع التسرب (`training/prepare_dataset.mjs`)
1. **التحقق الإلزامي من التراخيص والمصدر:** يُقبل فقط ما يملك مصدرًا صريحًا وترخيصًا ضمن القائمة البيضاء (`Apache-2.0`, `MIT`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC0`, `ODC-By`, `Public Domain`). يُرفض أي سجل يحمل `UNSPECIFIED` أو مصدرًا مجهولًا.
2. **منع التسرب العنقودي (`Group-Aware Splitting`):** يُقسّم البيانات وفق `cluster_id` بحيث لا تنقسم الصيغ المتقاربة لنفس السؤال بين `train.jsonl` (90%) و`val.jsonl` (5%) و`test.jsonl` (5%).
3. **منع تلوث الاختبارات:** يُفحص كل مثال تدريب ضد `tests/test_cases.json` و`tests/natural_dialogue/scenarios.json` و`tests/dialects/out_of_sample_suite.json` بعَتَبة `Jaccard >= 0.72`.

---

## 3. متطلبات GPU ومراحل التنفيذ ومخرجات التدريب
- **العتاد المطلوب (الحد الأدنى):** `1x NVIDIA GPU >= 24 GB VRAM` (مثل `RTX 3090 / RTX 4090 / A10G / L4`) أو `40–80 GB` (`A100`) لتدريب `Qwen/Qwen3-4B` بسياق `8192` token مع `gradient_checkpointing` و`bf16`.
- **المرحلة A — التحقق الجاف (`Dry Run`):**  
  `python3 training/train_qlora_sft.py --dry_run --train_file ./training/out/train.jsonl --val_file ./training/out/val.jsonl`
- **المرحلة B — SFT بالكمية (`training/train_qlora_sft.py`):**  
  `NF4 4-bit`، `LoRA r=16, alpha=32`، سياق `8192`، `epochs=2`.  
  **المخرجات المتوقعة:** `./weights/trained/sft_lora_qwen3_4b/adapter_model.safetensors` + `adapter_config.json`.
- **المرحلة C — محاذاة DPO (`training/train_dpo.py`):**  
  `beta=0.1` لترسيخ الصدق المعرفي والاعتراف بالمجهول والثبات على اللهجة.  
  **المخرجات المتوقعة:** `./weights/trained/dpo_lora_qwen3_4b/adapter_model.safetensors`.
- **المرحلة D — التصدير إلى GGUF (`training/export_lora_gguf.sh`):**  
  ينتج `./weights/trained/alhelbawey-polymath-v1-lora.gguf` + ملف البصمة `.sha256`.
