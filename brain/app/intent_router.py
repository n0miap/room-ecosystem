import re
from dataclasses import dataclass
from typing import Any, Optional

from .config import SLEEP_LOCKED_STATES


@dataclass(frozen=True)
class LocalIntent:
    action: str
    params: dict[str, Any]
    reply_text: str
    preset: str = "butler"


def is_quiet_hours_active(hour: int, sleep_state: str, start_hour: int = 23, end_hour: int = 7) -> bool:
    """Block loudspeaker playback when user is asleep or inside night quiet hours."""
    if str(sleep_state or "").strip().upper() in SLEEP_LOCKED_STATES:
        return True
    h = hour % 24
    if start_hour > end_hour:
        return h >= start_hour or h < end_hour
    if start_hour < end_hour:
        return start_hour <= h < end_hour
    return False


def parse_local_intent(utterance: str) -> Optional[LocalIntent]:
    """Deterministic <0.5s local control before falling back to cloud LLM."""
    text = re.sub(r"\s+", " ", (utterance or "").strip().lower())
    if not text:
        return None

    pct_match = re.search(r"(\d{1,3})\s*%", text)
    if ("đèn" in text or "bedlight" in text or "sáng" in text) and pct_match:
        pct = max(0, min(100, int(pct_match.group(1))))
        return LocalIntent(
            action="bedlight.set_brightness",
            params={"pct": pct},
            reply_text=f"Vâng, đã chỉnh đèn phòng về {pct}% rồi ạ.",
        )

    if any(k in text for k in ("tắt đèn", "off đèn", "turn off light")):
        return LocalIntent(
            action="bedlight.power",
            params={"on": False},
            reply_text="Đã tắt đèn giường ạ. Chúc bạn thư giãn.",
            preset="night",
        )

    if any(k in text for k in ("bật đèn", "mở đèn", "turn on light")):
        return LocalIntent(
            action="bedlight.power",
            params={"on": True},
            reply_text="Đã bật đèn phòng cho bạn rồi nhé.",
            preset="playful",
        )

    if any(k in text for k in ("tắt quạt", "ngừng quạt")):
        return LocalIntent(
            action="bedlight.fan",
            params={"on": False},
            reply_text="Đã tắt quạt giúp bạn.",
        )

    if any(k in text for k in ("bật quạt", "mở quạt")):
        return LocalIntent(
            action="bedlight.fan",
            params={"on": True},
            reply_text="Đã bật quạt rồi ạ.",
        )

    timer_match = re.search(r"(?:hẹn giờ|ngủ sau)\s*(\d{1,3})\s*(?:phút|p\b)", text)
    if timer_match:
        mins = max(5, min(240, int(timer_match.group(1))))
        return LocalIntent(
            action="bedlight.sleep_timer",
            params={"minutes": mins},
            reply_text=f"Đã đặt hẹn giờ ngủ {mins} phút, chúc ngủ ngon.",
            preset="night",
        )

    return None
