from dataclasses import dataclass
import os


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class BrainConfig:
    mqtt_host: str = os.getenv("MQTT_HOST", "localhost")
    mqtt_port: int = _env_int("MQTT_PORT", 1883)
    tts_worker_url: str = os.getenv("TTS_WORKER_URL", "http://192.168.100.50:8090")
    tts_speaker_preset: str = os.getenv("TTS_SPEAKER_PRESET", "butler")
    bedlight_url: str = os.getenv("BEDLIGHT_BASE_URL", "http://esp32-s3-bedlight.local")
    bedlight_token: str = os.getenv("BEDLIGHT_TOKEN", "")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    room_brain_token: str = os.getenv("ROOM_BRAIN_TOKEN", "")
    fft_udp_host: str = os.getenv("FFT_UDP_HOST", "192.168.100.145")
    fft_udp_port: int = _env_int("FFT_UDP_PORT", 12345)
    fft_stream_enabled: bool = _env_bool("FFT_STREAM_ENABLED", True)
    quiet_hours_start: int = _env_int("QUIET_HOURS_START", 23)
    quiet_hours_end: int = _env_int("QUIET_HOURS_END", 7)
    history_turns: int = _env_int("BRAIN_HISTORY_TURNS", 10)
    sqlite_path: str = os.getenv("SQLITE_PATH", "./data/room_brain.db")
    voice_cache_dir: str = os.getenv("VOICE_CACHE_DIR", "./data/voice_cache")


# Matches bedlight/include/AppTypes.h SleepDetectState values where audio must stay muted
SLEEP_LOCKED_STATES = frozenset({"PRE_SLEEP", "SLEEPING", "2", "3"})
