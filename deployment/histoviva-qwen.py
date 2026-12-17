"""Local CPU worker. Run from a private temporary directory with Python 3.11+."""
import hashlib
import json
import sys
from pathlib import Path

WEIGHTS = "47831d0e82f96b20e9034dba01a075ee06436654719f6a68289e49f1b65ce0e7"


def load_model(model_path):
    model_dir = Path(model_path).resolve(strict=True)
    with (model_dir / "model.safetensors").open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != WEIGHTS:
            raise ValueError("Unexpected Qwen3 weights")
    import torch
    from qwen_asr import Qwen3ForcedAligner

    torch.set_num_threads(2)
    model = Qwen3ForcedAligner.from_pretrained(
        str(model_dir), dtype=torch.float32, device_map="cpu",
        local_files_only=True, use_safetensors=True, trust_remote_code=False
    )
    return model


def align_rows(model, voice, request):
    import torch
    language = {"en": "English", "ru": "Russian"}[request["language"]]
    with torch.inference_mode():
        result = model.align(audio=str(Path(voice).resolve()),
                             text=request["text"], language=language)
    rows = [{"text": w.text, "start": float(w.start_time), "end": float(w.end_time)}
            for w in result[0]]
    return rows


def main():
    model = load_model(sys.argv[1])
    request = json.loads(Path("request.json").read_text(encoding="utf-8"))
    if len(sys.argv) == 3 and sys.argv[2] == "--batch":
        if not isinstance(request, list) or not 1 <= len(request) <= 120:
            raise ValueError("Invalid speech section count")
        for i, section in enumerate(request):
            voice = Path(f"voice-{i}.wav")
            rows = align_rows(model, voice, section)
            Path(f"result-{i}.json").write_text(json.dumps(rows, allow_nan=False), encoding="utf-8")
    else:
        rows = align_rows(model, "voice.wav", request)
        Path("result.json").write_text(json.dumps(rows, allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    main()
