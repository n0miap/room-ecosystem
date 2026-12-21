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


def evaluate_audio_mute_state(
    hour: int,
    sleep_state: str,
    start_hour: int = 23,
    end_hour: int = 7,
    *,
    ignore_clock_quiet_hours: bool = False,
    manual_quiet_mode: bool = False,
    emergency_override: bool = False,
) -> tuple[bool, str]:
    """Return (is_muted, reason) for TTS playback.

    Desktop PC audio passes ``ignore_clock_quiet_hours=True`` so night hours do not
    silently mute PC speakers/headphones unless Bedlight reports PRE_SLEEP/SLEEPING
    or the user explicitly toggles manual quiet mode.
    """
    if emergency_override:
        return False, ""
    if str(sleep_state or "").strip().upper() in SLEEP_LOCKED_STATES:
        return True, "sleep_state"
    if manual_quiet_mode:
        return True, "manual_quiet_mode"
    if not ignore_clock_quiet_hours:
        h = hour % 24
        in_clock = (h >= start_hour or h < end_hour) if start_hour > end_hour else (start_hour <= h < end_hour if start_hour < end_hour else False)
        if in_clock:
            return True, "clock_quiet_hours"
    return False, ""


def parse_local_intent(utterance: str) -> Optional[LocalIntent]:
    """Deterministic <0.5s local control before falling back to cloud LLM."""
    text = re.sub(r"\s+", " ", (utterance or "").strip().lower())
    if not text:
        return None

    # 1. Room scene shortcuts
    if any(k in text for k in ("tắt hết", "tắt toàn bộ", "ra ngoài", "all off")):
        return LocalIntent(
            action="bedlight.scene",
            params={"scene": "off"},
            reply_text="Đã tắt hết đèn và quạt giúp bạn rồi nha.",
            preset="night",
        )
    if any(k in text for k in ("chế độ ngủ", "giờ ngủ", "đi ngủ thôi", "scene ngủ")):
        return LocalIntent(
            action="bedlight.scene",
            params={"scene": "sleep"},
            reply_text="Chuyển sang chế độ ngủ êm dịu rồi ạ, chúc bạn ngủ ngon nhé.",
            preset="night",
        )
    if any(k in text for k in ("chế độ làm việc", "bật đèn học", "học bài", "làm việc")):
        return LocalIntent(
            action="bedlight.scene",
            params={"scene": "work"},
            reply_text="Đã bật chế độ làm việc sáng rõ và quạt mát cho bạn rồi nè.",
            preset="playful",
        )
    if any(k in text for k in ("thư giãn", "chế độ chill", "xem phim")):
        return LocalIntent(
            action="bedlight.scene",
            params={"scene": "chill"},
            reply_text="Đã bật chế độ chill nhẹ nhàng rồi nhé.",
            preset="butler",
        )

    # 2. LED Matrix FFT controls (check before generic lamp keywords)
    pct_match = re.search(r"(\d{1,3})\s*%", text)
    if any(k in text for k in ("led matrix", "ma trận", "fft", "nháy nhạc")):
        if pct_match:
            pct = max(0, min(100, int(pct_match.group(1))))
            return LocalIntent(
                action="bedlight.fft_brightness",
                params={"pct": pct},
                reply_text=f"Đã chỉnh độ sáng ma trận LED về {pct}% rồi nhé.",
            )
        if any(k in text for k in ("tắt", "off")):
            return LocalIntent(
                action="bedlight.fft_power",
                params={"on": False},
                reply_text="Đã tắt ma trận LED FFT giúp bạn rồi ạ.",
            )
        if any(k in text for k in ("bật", "mở", "on")):
            return LocalIntent(
                action="bedlight.fft_power",
                params={"on": True},
                reply_text="Đã bật ma trận LED FFT rồi nè!",
                preset="playful",
            )

    # 3. Bedlight brightness & power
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

    # 4. Fan SSR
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

    # 5. Sleep timer
    timer_match = re.search(r"(?:hẹn giờ|ngủ sau)\s*(\d{1,3})\s*(?:phút|p\b)", text)
    if timer_match:
        mins = max(5, min(180, int(timer_match.group(1))))
        return LocalIntent(
            action="bedlight.sleep_timer",
            params={"minutes": mins},
            reply_text=f"Đã đặt hẹn giờ ngủ {mins} phút, chúc ngủ ngon.",
            preset="night",
        )

    # 6. Sensor / room telemetry queries (yield to PC stats / sleep history when mentioned)
    _non_room_targets = ("gpu", "cpu", "rtx", "vram", "laptop", "máy tính", "pc", "giấc ngủ", "hôm qua ngủ", "phiên ngủ", "lịch sử ngủ", "sleep log")
    if any(k in text for k in ("nhiệt độ", "độ ẩm", "co2", "bao nhiêu độ", "ánh sáng", "trong phòng sao")) and not any(t in text for t in _non_room_targets):
        return LocalIntent(
            action="room.sensor_query",
            params={},
            reply_text="Để em kiểm tra cảm biến phòng ngay nhé.",
            preset="butler",
        )

    return None


def format_room_sensor_reply(room_ctx: dict[str, Any]) -> str:
    """Format a crisp spoken summary of live room temperature/humidity/CO2/lux."""
    if not room_ctx:
        return "Hiện tại em chưa nhận được số liệu mới từ Bedlight và cảm biến FFT ạ."
    parts: list[str] = []
    temp = room_ctx.get("temp_c")
    hum = room_ctx.get("hum")
    co2 = room_ctx.get("co2_ppm")
    lux = room_ctx.get("lux")
    if temp is not None:
        parts.append(f"nhiệt độ khoảng {float(temp):.1f} độ C")
    if hum is not None and float(hum) > 0:
        parts.append(f"độ ẩm {float(hum):.0f}%")
    if co2 is not None and int(co2) > 0:
        parts.append(f"C Ô hai đang là {int(co2)} ppm")
    if lux is not None:
        parts.append(f"ánh sáng {float(lux):.1f} lux")
    if not parts:
        return "Bedlight đang online nhưng cảm biến môi trường chưa có số liệu mới ạ."
    summary = ", ".join(parts)
    co2_note = " Không khí hơi bí rồi đó, nhớ bật quạt hoặc mở hé cửa nha." if co2 and int(co2) >= 1200 else ""
    return f"Trong phòng hiện tại {summary}.{co2_note}"


def format_room_sensor_reply_ja(room_ctx: dict[str, Any]) -> str:
    """Format a short spoken Japanese room telemetry summary for Anna."""
    if not room_ctx:
        return "まだ部屋の新しいセンサーデータが届いてないみたい。"
    parts: list[str] = []
    temp = room_ctx.get("temp_c")
    hum = room_ctx.get("hum")
    co2 = room_ctx.get("co2_ppm")
    lux = room_ctx.get("lux")
    if temp is not None:
        parts.append(f"気温は{float(temp):.1f}度")
    if hum is not None and float(hum) > 0:
        parts.append(f"湿度は{float(hum):.0f}パーセント")
    if co2 is not None and int(co2) > 0:
        parts.append(f"二酸化炭素は{int(co2)}ピーピーエム")
    if lux is not None:
        parts.append(f"明るさは{float(lux):.1f}ルクス")
    if not parts:
        return "ベッドライトはつながってるけど、環境データはまだこれからだよ。"
    co2_note = "ちょっと空気がこもってるから、換気か扇風機をつけようね。" if co2 and int(co2) >= 1200 else ""
    return f"今の部屋は、{'、'.join(parts)}だよ。{co2_note}"


def localize_intent_reply(
    intent: LocalIntent,
    room_ctx: dict[str, Any],
    language: str = "vi",
) -> tuple[str, str]:
    """Return (speak_text, subtitle_text) for a matched local intent."""
    vi_reply = format_room_sensor_reply(room_ctx) if intent.action == "room.sensor_query" else intent.reply_text
    if not str(language or "vi").strip().lower().startswith("ja"):
        return vi_reply, vi_reply

    act = intent.action
    params = intent.params or {}
    if act == "room.sensor_query":
        ja_reply = format_room_sensor_reply_ja(room_ctx)
    elif act == "bedlight.scene":
        scene = str(params.get("scene") or "chill")
        ja_map = {
            "off": "はーい、ライトと扇風機をぜんぶ消したよ。気をつけていってらっしゃい。",
            "sleep": "おやすみモードに切り替えたよ。今日もゆっくり休んでね、おやすみ。",
            "work": "集中モードにしたよ！明るくしたから一緒にがんばろー。",
            "chill": "チルモードに切り替えたよ。のんびりリラックスしてね。",
        }
        ja_reply = ja_map.get(scene, "シーンを切り替えたよ。")
    elif act == "bedlight.fft_brightness":
        pct = max(0, min(100, int(params.get("pct", 50))))
        ja_reply = f"エルイーディーマトリクスの明るさを{pct}パーセントにしたよ。"
    elif act == "bedlight.fft_power":
        ja_reply = "エルイーディーマトリクスをつけたよ！" if params.get("on") else "エルイーディーマトリクスを消したよ。"
    elif act == "bedlight.set_brightness":
        pct = max(0, min(100, int(params.get("pct", 50))))
        ja_reply = f"はーい、部屋のライトを{pct}パーセントにしたよ。"
    elif act == "bedlight.power":
        ja_reply = "ライトをつけたよ！" if params.get("on") else "ベッドライトを消したよ。ゆっくり休んでね。"
    elif act == "bedlight.fan":
        ja_reply = "扇風機をつけたよ。" if params.get("on") else "扇風機を止めたよ。"
    elif act == "bedlight.sleep_timer":
        mins = max(5, min(180, int(params.get("minutes", 30))))
        ja_reply = f"スリープタイマーを{mins}分にセットしたよ。おやすみー。"
    else:
        ja_reply = "了解だよ、やっておいたよ。"
    return ja_reply, vi_reply
