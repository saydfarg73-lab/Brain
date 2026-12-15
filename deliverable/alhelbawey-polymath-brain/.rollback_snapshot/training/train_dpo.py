#!/usr/bin/env python3
"""
ALHELBAWEY POLYMATH BRAIN — DPO Alignment Script (External GPU Only)
Aligns truthfulness, anti-hallucination refusal, and dialect consistency.
Minimum Hardware: 1x GPU >= 24 GB VRAM.
Status: NOT_EXECUTED_IN_SANDBOX
"""
import argparse
import json
import os
import sys


def validate_dpo_schema(path_str):
    if not os.path.exists(path_str):
        return False, f"Missing DPO dataset file: {path_str}"
    count = 0
    with open(path_str, "r", encoding="utf-8") as f:
        for idx, line in enumerate(f, 1):
            if not line.strip():
                continue
            row = json.loads(line)
            if "prompt" not in row or "chosen" not in row or "rejected" not in row:
                return False, f"Line {idx} missing required DPO fields (prompt, chosen, rejected)"
            count += 1
    return True, count


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base_model", default="Qwen/Qwen3-4B")
    parser.add_argument("--sft_adapter", default="./weights/trained/sft_lora_qwen3_4b")
    parser.add_argument("--dpo_file", default="./training/out/dpo_pairs.jsonl")
    parser.add_argument("--output_dir", default="./weights/trained/dpo_lora_qwen3_4b")
    parser.add_argument("--dry_run", action="store_true", help="Validate DPO schema & paths without GPU training")
    args = parser.parse_args()

    if args.dry_run:
        ok, info = validate_dpo_schema(args.dpo_file)
        print(
            json.dumps(
                {
                    "mode": "DRY_RUN_VALIDATION_ONLY",
                    "training_executed": False,
                    "base_model": args.base_model,
                    "sft_adapter": args.sft_adapter,
                    "dpo_file_valid": ok,
                    "dpo_pairs_or_error": info,
                    "required_gpu_vram_gb": 24,
                    "expected_output_dir": args.output_dir,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        sys.exit(0 if ok else 2)

    import torch
    from datasets import load_dataset
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
    from peft import PeftModel
    from trl import DPOTrainer, DPOConfig

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU (>= 24 GB VRAM) is required for DPO alignment.")

    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_use_double_quant=True,
        bnb_4bit_compute_dtype=torch.bfloat16,
    )

    tokenizer = AutoTokenizer.from_pretrained(args.base_model)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    base = AutoModelForCausalLM.from_pretrained(
        args.base_model,
        quantization_config=bnb_config,
        device_map="auto",
        torch_dtype=torch.bfloat16,
    )
    model = PeftModel.from_pretrained(base, args.sft_adapter, is_trainable=True)
    dataset = load_dataset("json", data_files={"train": args.dpo_file})["train"]

    dpo_args = DPOConfig(
        output_dir=args.output_dir,
        beta=0.1,
        learning_rate=5e-6,
        num_train_epochs=1,
        per_device_train_batch_size=1,
        gradient_accumulation_steps=8,
        max_length=4096,
        max_prompt_length=2048,
        bf16=True,
        logging_steps=10,
    )

    trainer = DPOTrainer(
        model=model,
        ref_model=None,
        args=dpo_args,
        train_dataset=dataset,
        processing_class=tokenizer,
    )
    trainer.train()
    trainer.save_model(args.output_dir)


if __name__ == "__main__":
    main()
