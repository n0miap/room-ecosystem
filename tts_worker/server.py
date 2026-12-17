import os
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field


VOICE_ROOT = Path(os.getenv("ANNA_VOICE_DIR", Path(__file__).parent / "voices" / "anna_yanami"))
TTS_BACKEND = os.getenv("TTS_BACKEND", "stub")  # stub | fish_speech | gpt_sovits
PRESETS = {
    "playful": VOICE_ROOT / "playful.wav",
    "butler": VOICE_ROOT / "butler.wav",
    "night": VOICE_ROOT / "night.wav",
}


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    preset: Literal["playful", "butler", "night"] = "butler"
    language: str = "vi"


app = FastAPI(title="Waifu TTS Worker (RTX 5050)", version="0.1.0")


@app.get("/health")
def health():
    gpu_info = {"cuda": False, "device": "cpu"}
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            gpu_info = {
                "cuda": True,
                "device": torch.cuda.get_device_name(0),
                "capability": list(torch.cuda.get_device_capability(0)),
            }
    except ImportError:
        pass

    return {
        "status": "ok",
        "backend": TTS_BACKEND,
        "gpu": gpu_info,
        "refs_present": {k: p.is_file() for k, p in PRESETS.items()},
    }


@app.post("/tts")
def synthesize(req: TtsRequest):
    ref_path = PRESETS[req.preset]
    if TTS_BACKEND == "stub":
        return {
            "ok": True,
            "backend": "stub",
            "preset": req.preset,
            "ref_wav": str(ref_path),
            "ref_exists": ref_path.is_file(),
            "text": req.text,
            "note": "Wire Fish Speech or GPT-SoVITS inference here once ref WAVs and cu128 model weights are installed.",
        }
    raise HTTPException(status_code=501, detail=f"Backend '{TTS_BACKEND}' adapter not configured yet")
