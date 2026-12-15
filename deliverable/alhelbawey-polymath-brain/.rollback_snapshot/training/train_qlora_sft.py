#!/usr/bin/env python3
"""
ALHELBAWEY POLYMATH BRAIN — QLoRA SFT Training Script (External GPU Only)
Target Base: Qwen/Qwen3-4B (Apache-2.0) | Context: 8192 tokens
Minimum Hardware: 1x GPU >= 24 GB VRAM (RTX 3090 / 4090 / A10G / L4 / A100)
Requires: torch>=2.4, transformers>=4.51, peft>=0.14, trl>=0.15, bitsandbytes>=0.45
Status: NOT_EXECUTED_IN_SANDBOX (Run on external GPU only)
"""
import argparse
import json
import os
import sys


def format_qwen3_chat(example, tokenizer):
    messages = [
        {
            "role": "system",
            "content": (
                "أنت العقل المعرفي لمنصة الهلباوي وعطية ليجال مايند. "
                "ميّز بين الحقيقة المؤكدة والاستنتاج والرأي، ولا تختلق مراجع أو مواد قانونية أبدًا."
            ),
        },
        {"role": "user", "content": example["prompt"]},
        {"role": "assistant", "content": example["response"]},
    ]
    return {"text": tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=False)}


def validate_jsonl_schema(path_str):
    if not os.path.exists(path_str):
        return False, f"Missing dataset file: {path_str}"
    count = 0
    with open(path_str, "r", encoding="utf-8") as f:
        for idx, line in enumerate(f, 1):
            if not line.strip():
                continue
            row = json.loads(line)
            if "prompt" not in row or "response" not in row or "license" not in row or "source" not in row:
                return False, f"Line {idx} missing required fields (prompt, response, license, source)"
            count += 1
    return True, count


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base_model", default="Qwen/Qwen3-4B")
    parser.add_argument("--train_file", default="./training/out/train.jsonl")
    parser.add_argument("--val_file", default="./training/out/val.jsonl")
    parser.add_argument("--output_dir", default="./weights/trained/sft_lora_qwen3_4b")
    parser.add_argument("--max_seq_length", type=int, default=8192)
    parser.add_argument("--epochs", type=int, default=2)
    parser.add_argument("--dry_run", action="store_true", help="Validate config & dataset schema without GPU training")
    args = parser.parse_args()

    if args.dry_run:
        ok_tr, info_tr = validate_jsonl_schema(args.train_file)
        ok_va, info_va = validate_jsonl_schema(args.val_file)
        summary = {
            "mode": "DRY_RUN_VALIDATION_ONLY",
            "training_executed": False,
            "base_model": args.base_model,
            "max_seq_length": args.max_seq_length,
            "required_gpu_vram_gb": 24,
            "lora_rank": 16,
            "lora_alpha": 32,
            "train_file_valid": ok_tr,
            "train_records_or_error": info_tr,
            "val_file_valid": ok_va,
            "val_records_or_error": info_va,
            "expected_output_dir": args.output_dir,
        }
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        sys.exit(0 if (ok_tr and ok_va) else 2)

    import torch
    from datasets import load_dataset
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
    from peft import LoraConfig
    from trl import SFTTrainer, SFTConfig

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU (>= 24 GB VRAM) is required for QLoRA SFT training.")

    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
    if vram_gb < 20:
        raise RuntimeError(f"Insufficient GPU VRAM ({vram_gb:.1f} GB). At least 24 GB VRAM is recommended for 8192 context.")

    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_use_double_quant=True,
        bnb_4bit_compute_dtype=torch.bfloat16,
    )

    tokenizer = AutoTokenizer.from_pretrained(args.base_model, trust_remote_code=False)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        args.base_model,
        quantization_config=bnb_config,
        device_map="auto",
        torch_dtype=torch.bfloat16,
    )
    model.gradient_checkpointing_enable()

    dataset = load_dataset("json", data_files={"train": args.train_file, "validation": args.val_file})
    dataset = dataset.map(lambda ex: format_qwen3_chat(ex, tokenizer))

    lora_config = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    )

    sft_config = SFTConfig(
        output_dir=args.output_dir,
        max_length=args.max_seq_length,
        num_train_epochs=args.epochs,
        per_device_train_batch_size=1,
        gradient_accumulation_steps=16,
        gradient_checkpointing=True,
        learning_rate=2e-4,
        lr_scheduler_type="cosine",
        warmup_ratio=0.05,
        bf16=True,
        logging_steps=10,
        eval_strategy="steps",
        eval_steps=100,
        save_strategy="steps",
        save_steps=200,
        dataset_text_field="text",
    )

    trainer = SFTTrainer(
        model=model,
        args=sft_config,
        train_dataset=dataset["train"],
        eval_dataset=dataset["validation"],
        peft_config=lora_config,
        processing_class=tokenizer,
    )
    trainer.train()
    trainer.save_model(args.output_dir)
    tokenizer.save_pretrained(args.output_dir)


if __name__ == "__main__":
    main()
