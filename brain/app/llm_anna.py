"""Gemini API client with Anna Yanami (Makeine) waifu butler persona & room context."""

from __future__ import annotations

import json
import re
from typing import Any, Optional
from urllib import error as urllib_error
from urllib import request as urllib_request


ANNA_SYSTEM_PROMPT = (
    "Bạn là Anna Yanami (trong Makeine), đóng vai trợ lý phòng thông minh nói tiếng Việt tự nhiên, "
    "nhí nhảnh, hơi cà khịa nhẹ nhưng rất quan tâm chủ nhân (nomiap). "
    "Trả lời ngắn gọn 1–3 câu tự nhiên để đọc thành tiếng qua loa (không dùng markdown, không ký tự đặc biệt thừa, "
    "phiên âm nhẹ các từ khó đọc nếu cần). Dựa vào thông tin phòng thực tế nếu được hỏi."
)

ANNA_SYSTEM_PROMPT_JA = (
    "あなたは『負けヒロインが多すぎる！』の八奈見杏菜です。ご主人（nomiap）のスマートルームの可愛いアシスタントとして、"
    "明るく少しだけからかいながらも優しい口調で話してください。"
    "必ず次のJSON形式だけを返してください（markdownやコードブロック不要）:\n"
    '{"jp":"音声で読み上げる自然で短い日本語1〜3文（ローマ字・記号・絵文字なし）",'
    '"vi":"jpの意味をそのまま自然に訳したベトナム語字幕",'
    '"emotion":"playful"}'
    "\nemotion は playful / butler / night のいずれか1つにしてください。部屋の状態を聞かれたら下記の情報を使って答えてください。"
)

_ALLOWED_PRESETS = frozenset({"playful", "butler", "night", "tease", "alert"})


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
    model: str = "gemini-3.5-flash-lite",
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


def _parse_bilingual_json(raw: str) -> Optional[tuple[str, str, str]]:
    text = (raw or "").strip()
    if not text:
        return None
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.IGNORECASE).strip()
    data: Any = None
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if not m:
            return None
        try:
            data = json.loads(m.group(0))
        except json.JSONDecodeError:
            return None
    if not isinstance(data, dict):
        return None
    jp = str(data.get("jp") or "").strip()
    vi = str(data.get("vi") or "").strip()
    emotion = str(data.get("emotion") or "playful").strip().lower()
    if emotion not in _ALLOWED_PRESETS:
        emotion = "playful"
    if not jp:
        return None
    if not vi:
        vi = jp
    return jp, vi, emotion


def ask_gemini_anna_bilingual(
    user_text: str,
    history: list[dict[str, Any]],
    room_context: dict[str, Any],
    api_key: str,
    language: str = "vi",
    model: str = "gemini-3.5-flash-lite",
    timeout: float = 12.0,
) -> dict[str, str]:
    """Return dict with speak_text, subtitle_text, preset, and language ('vi'|'ja')."""
    lang = "ja" if str(language or "vi").strip().lower().startswith("ja") else "vi"
    if lang == "vi":
        reply, preset = ask_gemini_anna(
            user_text=user_text,
            history=history,
            room_context=room_context,
            api_key=api_key,
            model=model,
            timeout=timeout,
        )
        return {"speak_text": reply, "subtitle_text": reply, "preset": preset, "language": "vi"}

    key = (api_key or "").strip()
    if not key:
        return {
            "speak_text": "まだジェミニのキーが設定されてないから、部屋のクイック操作だけできるよ。",
            "subtitle_text": "Em chưa được gắn GEMINI_API_KEY nên chỉ nghe hiểu các lệnh điều khiển phòng nhanh thôi ạ.",
            "preset": "butler",
            "language": "ja",
        }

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

    gen_cfg: dict[str, Any] = {
        "temperature": 0.75,
        "maxOutputTokens": 512,
        "responseMimeType": "application/json",
    }
    if "2.5" in model:
        gen_cfg["thinkingConfig"] = {"thinkingBudget": 0}

    body = {
        "systemInstruction": {
            "parts": [{"text": f"{ANNA_SYSTEM_PROMPT_JA}\n{_format_room_context(room_context)}"}]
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
        raw_reply = "".join(str(p.get("text") or "") for p in parts).strip()
        parsed = _parse_bilingual_json(raw_reply)
        if parsed is None:
            looks_like_json = (
                raw_reply.lstrip().startswith("{")
                or raw_reply.lstrip().startswith("```")
                or '"jp"' in raw_reply
                or '"vi"' in raw_reply
            )
            if raw_reply and not looks_like_json:
                return {
                    "speak_text": raw_reply[:240],
                    "subtitle_text": raw_reply[:240],
                    "preset": "playful",
                    "language": "ja",
                }
            return {
                "speak_text": "あれ、ちょっと言葉につまっちゃった。もう一回言ってくれる？",
                "subtitle_text": "Ủa tự nhiên em khựng một nhịp, bạn nói lại lần nữa được hông?",
                "preset": "playful",
                "language": "ja",
            }
        jp, vi, emotion = parsed
        return {"speak_text": jp, "subtitle_text": vi, "preset": emotion, "language": "ja"}
    except (urllib_error.URLError, TimeoutError, json.JSONDecodeError, OSError, IndexError):
        return {
            "speak_text": "ごめんね、今ネットがちょっと不安定みたい。もう少しあとで聞いてね。",
            "subtitle_text": "Mạng lên Gemini hơi chập chờn rồi, bạn hỏi lại xíu nữa nha.",
            "preset": "butler",
            "language": "ja",
        }
