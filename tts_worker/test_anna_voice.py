from pathlib import Path
import time
import torch
import soundfile as sf
from qwen_tts import Qwen3TTSModel


ROOT = Path(__file__).parent
VOICE_DIR = ROOT / "voices" / "anna_yanami"
OUT_DIR = ROOT / "outputs"
OUT_DIR.mkdir(parents=True, exist_ok=True)

MODEL_ID = "g-group-ai-lab/gwen-tts-0.6B"

SAMPLES = [
    ("butler", "Chào mừng chủ nhân về phòng ạ. Đèn giường đang bật ở mức ba mươi lăm phần trăm, không khí rất dễ chịu."),
    ("playful", "Này này, khuya rồi đấy nhé, đừng có thức cày code quá muộn nữa nha!"),
    ("night", "Chúc ngủ ngon ạ. Mình đã chuyển hệ thống sang chế độ im lặng ban đêm rồi."),
]


def main() -> None:
    print("CUDA available:", torch.cuda.is_available(), torch.cuda.get_device_name(0))
    t_load = time.perf_counter()
    model = Qwen3TTSModel.from_pretrained(
        MODEL_ID,
        device_map="cuda:0",
        dtype=torch.bfloat16,
        attn_implementation="sdpa",
    )
    print(f"Model loaded in {time.perf_counter() - t_load:.2f}s")
    if hasattr(model, "get_supported_languages"):
        print("Supported languages:", model.get_supported_languages())

    for preset, text in SAMPLES:
        ref_wav = VOICE_DIR / f"{preset}.wav"
        prompt = model.create_voice_clone_prompt(ref_audio=str(ref_wav), x_vector_only_mode=True)
        t0 = time.perf_counter()
        wavs, sr = model.generate_voice_clone(
            text=text,
            language="vietnamese",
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
        dt = time.perf_counter() - t0
        dur = len(wavs[0]) / sr
        out_path = OUT_DIR / f"anna_{preset}.wav"
        sf.write(str(out_path), wavs[0], sr)
        print(f"[{preset}] audio={dur:.2f}s gen={dt:.2f}s RTF={dt/max(dur, 0.01):.2f} -> {out_path}")

    if torch.cuda.is_available():
        vram_mb = torch.cuda.max_memory_allocated() / (1024 * 1024)
        print(f"Peak VRAM allocated: {vram_mb:.1f} MB")


if __name__ == "__main__":
    main()
