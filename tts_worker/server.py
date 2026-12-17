import io
import os
from pathlib import Path
from threading import Lock
import time
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, Field


VOICE_ROOT = Path(os.getenv("ANNA_VOICE_DIR", Path(__file__).parent / "voices" / "anna_yanami"))
TTS_BACKEND = os.getenv("TTS_BACKEND", "gwen_tts")  # gwen_tts | stub
GWEN_MODEL_ID = os.getenv("GWEN_MODEL_ID", "g-group-ai-lab/gwen-tts-0.6B")
PRESETS = {
    "playful": VOICE_ROOT / "playful.wav",
    "butler": VOICE_ROOT / "butler.wav",
    "night": VOICE_ROOT / "night.wav",
}


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    preset: Literal["playful", "butler", "night"] = "butler"
    language: str = "vietnamese"


class GwenVoiceEngine:
    def __init__(self, model_id: str) -> None:
        self.model_id = model_id
        self._model = None
        self._prompts: dict[str, object] = {}
        self._lock = Lock()

    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        import torch
        from qwen_tts import Qwen3TTSModel

        device = "cuda:0" if torch.cuda.is_available() else "cpu"
        dtype = torch.bfloat16 if torch.cuda.is_available() else torch.float32
        self._model = Qwen3TTSModel.from_pretrained(
            self.model_id,
            device_map=device,
            dtype=dtype,
            attn_implementation="sdpa",
        )

    def _get_prompt(self, preset: str, ref_wav: Path):
        if preset in self._prompts:
            return self._prompts[preset]
        if not ref_wav.is_file():
            raise HTTPException(status_code=404, detail=f"Missing reference clip: {ref_wav}")
        prompt = self._model.create_voice_clone_prompt(
            ref_audio=str(ref_wav),
            x_vector_only_mode=True,
        )
        self._prompts[preset] = prompt
        return prompt

    def synthesize_wav(self, text: str, preset: str, language: str) -> tuple[bytes, int, float]:
        import soundfile as sf

        ref_wav = PRESETS[preset]
        with self._lock:
            self._ensure_loaded()
            prompt = self._get_prompt(preset, ref_wav)
            t0 = time.perf_counter()
            wavs, sr = self._model.generate_voice_clone(
                text=text,
                language=language,
                voice_clone_prompt=prompt,
                temperature=0.3,
                top_k=20,
                top_p=0.9,
                max_new_tokens=2048,
                repetition_penalty=2.0,
                subtalker_do_sample=True,
                subtalker_temperature=0.1,
                subtalker_top_k=20,
                subtalker_top_p=1.0,
            )
            elapsed = time.perf_counter() - t0

        buf = io.BytesIO()
        sf.write(buf, wavs[0], sr, format="WAV", subtype="PCM_16")
        return buf.getvalue(), int(sr), elapsed


_engine = GwenVoiceEngine(GWEN_MODEL_ID)
app = FastAPI(title="Waifu TTS Worker (RTX 5050)", version="0.2.0")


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
        "model_id": GWEN_MODEL_ID,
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
        }
    if TTS_BACKEND != "gwen_tts":
        raise HTTPException(status_code=501, detail=f"Unsupported backend: {TTS_BACKEND}")

    wav_bytes, sr, elapsed = _engine.synthesize_wav(req.text, req.preset, req.language)
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "X-Sample-Rate": str(sr),
            "X-Gen-Seconds": f"{elapsed:.3f}",
            "X-Voice-Preset": req.preset,
        },
    )
