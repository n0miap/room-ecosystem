"""Gemini API client with Anna Yanami (Makeine) waifu butler persona & room context."""

from __future__ import annotations

import json
from typing import Any
from urllib import error as urllib_error
from urllib import request as urllib_request


ANNA_SYSTEM_PROMPT = (
    "Bạn là Anna Yanami (trong Makeine), đóng vai trợ lý phòng thông minh nói tiếng Việt tự nhiên, "
    "nhí nhảnh, hơi cà khịa nhẹ nhưng rất quan tâm chủ nhân (nomiap). "
    "Trả lời ngắn gọn 1–3 câu tự nhiên để đọc thành tiếng qua loa (không dùng markdown, không ký tự đặc biệt thừa, "
    "phiên âm nhẹ các từ khó đọc nếu cần). Dựa vào thông tin phòng thực tế nếu được hỏi."
)


def _format_room_context(room_context: dict[str, Any]) -> str:
    if not room_context:
        return "Trạng thái phòng: chưa có telemetry mới."
    bits = []
    if room_context.get("sleep_state"):
        bits.append(f"ngủ={room_context['sleep_state']}")
    if room_context.get("temp_c") is not None:
        bits.append(f"nhiệt độ={room_context['temp_c']}°C")
    if room_context.get("hum") is not None:
        bits.append(f"ẩm={room_context['hum']}%")
    if room_context.get("co2_ppm") is not None:
        bits.append(f"CO2={room_context['co2_ppm']}ppm")
    if room_context.get("lux") is not None:
        bits.append(f"lux={room_context['lux']}")
    return "Trạng thái phòng hiện tại: " + (", ".join(bits) if bits else "bình thường")


def ask_gemini_anna(
    user_text: str,
    history: list[dict[str, Any]],
    room_context: dict[str, Any],
    api_key: str,
    model: str = "gemini-2.5-flash",
    timeout: float = 12.0,
) -> tuple[str, str]:
    """Return (reply_text, preset) from Gemini REST API or clean local fallback."""
    key = (api_key or "").strip()
    if not key:
        return (
            "Em chưa được gắn GEMINI_API_KEY nên chỉ nghe hiểu các lệnh điều khiển phòng nhanh thôi ạ.",
            "butler",
        )

    contents: list[dict[str, Any]] = []
    for turn in history[-10:]:
        role = "model" if turn.get("role") == "assistant" else "user"
        txt = str(turn.get("text") or "").strip()
        if not txt:
            continue
        if not contents and role == "model":
            continue
        if contents and contents[-1]["role"] == role:
            contents[-1]["parts"][0]["text"] += "\n" + txt
        else:
            contents.append({"role": role, "parts": [{"text": txt}]})
    if contents and contents[-1]["role"] == "user":
        contents[-1]["parts"][0]["text"] += "\n" + user_text
    else:
        contents.append({"role": "user", "parts": [{"text": user_text}]})

    gen_cfg: dict[str, Any] = {"temperature": 0.75, "maxOutputTokens": 220}
    if "2.5" in model:
        gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}

    body = {
        "systemInstruction": {
            "parts": [{"text": f"{ANNA_SYSTEM_PROMPT}\n{_format_room_context(room_context)}"}]
        },
        "contents": contents,
        "generationConfig": gen_cfg,
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    req = urllib_request.Request(
        url,
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": key},
        method="POST",
    )
    try:
        with urllib_request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        candidates = data.get("candidates") or []
        parts = (((candidates[0] or {}).get("content") or {}).get("parts") or []) if candidates else []
        reply = "".join(str(p.get("text") or "") for p in parts).strip()
        if not reply:
            return "Ủa tự nhiên em khựng một nhịp, bạn nói lại lần nữa được hông?", "playful"
        return reply, "playful"
    except (urllib_error.URLError, TimeoutError, json.JSONDecodeError, OSError, IndexError):
        return "Mạng lên Gemini hơi chập chờn rồi, bạn hỏi lại xíu nữa nha.", "butler"
