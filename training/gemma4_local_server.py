"""
Standalone keyless local OpenAI-compatible inference server for google/gemma-4-E4B-it.

Supports text + base64 image inputs using Hugging Face Transformers (Gemma4ForConditionalGeneration)
without any commercial API keys. Requires a GPU or >=16 GB RAM and downloaded weights in
models/gemma-4-E4B-it/ (see scripts/clone_gemma4_e4b.sh).

Run:
  pip install transformers torch accelerate pillow
  python3 training/gemma4_local_server.py --model-dir models/gemma-4-E4B-it --port 8080
Then export:
  LOCAL_GEMMA_BASE_URL=http://127.0.0.1:8080/v1
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


def decode_image_data_url(url: str):
    from PIL import Image

    if url.startswith("data:") and "," in url:
        _, b64 = url.split(",", 1)
        raw = base64.b64decode(b64)
        return Image.open(io.BytesIO(raw)).convert("RGB")
    raise ValueError("Only data:image/...;base64 payloads are supported in local mode.")


class Gemma4Runtime:
    def __init__(self, model_dir: str, device: str = "auto") -> None:
        import torch
        from transformers import AutoProcessor, Gemma4ForConditionalGeneration

        if not os.path.isdir(model_dir):
            raise FileNotFoundError(f"Model directory not found: {model_dir}")
        weights_path = os.path.join(model_dir, "model.safetensors")
        if not os.path.isfile(weights_path):
            raise FileNotFoundError(
                f"model.safetensors not found in {model_dir}. Run ./scripts/clone_gemma4_e4b.sh first."
            )

        self.model_dir = model_dir
        self.processor = AutoProcessor.from_pretrained(model_dir)
        dtype = torch.bfloat16 if torch.cuda.is_available() else torch.float32
        self.model = Gemma4ForConditionalGeneration.from_pretrained(
            model_dir,
            torch_dtype=dtype,
            device_map=device,
        )
        self.model.eval()

    def chat_completion(self, payload: dict[str, Any]) -> dict[str, Any]:
        import torch

        messages = payload.get("messages") or []
        max_new_tokens = int(payload.get("max_tokens") or 900)
        temperature = float(payload.get("temperature") or 0.2)

        hf_messages = []
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if isinstance(content, str):
                hf_messages.append({"role": role, "content": [{"type": "text", "text": content}]})
            elif isinstance(content, list):
                parts = []
                for item in content:
                    if item.get("type") == "text":
                        parts.append({"type": "text", "text": item.get("text", "")})
                    elif item.get("type") == "image_url":
                        img_url = (item.get("image_url") or {}).get("url", "")
                        if img_url:
                            parts.append({"type": "image", "image": decode_image_data_url(img_url)})
                hf_messages.append({"role": role, "content": parts})

        inputs = self.processor.apply_chat_template(
            hf_messages,
            tokenize=True,
            return_dict=True,
            return_tensors="pt",
            add_generation_prompt=True,
        ).to(self.model.device)

        input_len = inputs["input_ids"].shape[-1]
        with torch.inference_mode():
            outputs = self.model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                do_sample=temperature > 0.05,
                temperature=temperature if temperature > 0.05 else None,
            )
        generated_text = self.processor.decode(outputs[0][input_len:], skip_special_tokens=True).strip()

        return {
            "id": f"gemma4-local-{int(time.time())}",
            "object": "chat.completion",
            "created": int(time.time()),
            "model": payload.get("model") or "google/gemma-4-E4B-it",
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": generated_text},
                    "finish_reason": "stop",
                }
            ],
        }


def make_handler(runtime: Gemma4Runtime):
    class Handler(BaseHTTPRequestHandler):
        def _send_json(self, code: int, obj: dict[str, Any]) -> None:
            raw = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:
            if self.path in ("/health", "/v1/models"):
                self._send_json(
                    200,
                    {
                        "status": "ok",
                        "model": "google/gemma-4-E4B-it",
                        "model_dir": runtime.model_dir,
                    },
                )
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:
            if self.path not in ("/v1/chat/completions", "/chat/completions"):
                self._send_json(404, {"error": "Not found"})
                return
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
                result = runtime.chat_completion(payload)
                self._send_json(200, result)
            except Exception as exc:  # noqa: BLE001
                self._send_json(500, {"error": str(exc)})

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description="Local keyless Gemma 4 E4B-it OpenAI-compatible server")
    parser.add_argument("--model-dir", default="models/gemma-4-E4B-it")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--device", default="auto")
    args = parser.parse_args()

    runtime = Gemma4Runtime(args.model_dir, device=args.device)
    server = ThreadingHTTPServer((args.host, args.port), make_handler(runtime))
    print(f"Serving google/gemma-4-E4B-it locally at http://{args.host}:{args.port}/v1 (no API key required)")
    server.serve_forever()


if __name__ == "__main__":
    main()
