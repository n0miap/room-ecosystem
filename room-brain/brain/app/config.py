from dataclasses import dataclass
import os
from pathlib import Path
from typing import Optional


def load_env_file(env_path: Optional[str] = None) -> None:
    """Minimal stdlib .env loader (no python-dotenv dependency; real env vars win)."""
    path = Path(env_path) if env_path else Path(__file__).resolve().parents[2] / ".env"
    if not path.is_file():
        return
    try:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if not key:
                continue
            if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                val = val[1:-1]
            os.environ.setdefault(key, val)
    except OSError:
        return


load_env_file()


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
    tts_worker_url: str = os.getenv("TTS_WORKER_URL", "http://127.0.0.1:8090")
    tts_speaker_preset: str = os.getenv("TTS_SPEAKER_PRESET", "butler")
    bedlight_url: str = os.getenv("BEDLIGHT_BASE_URL", "http://esp32-s3-bedlight.local")
    bedlight_token: str = os.getenv("BEDLIGHT_TOKEN", "")
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    gemini_smart_model: str = os.getenv("GEMINI_SMART_MODEL", "gemini-4-helium")
    gemini_transcribe_model: str = os.getenv("GEMINI_TRANSCRIBE_MODEL", "gemini-3.5-transcribe")
    room_brain_token: str = os.getenv("ROOM_BRAIN_TOKEN", "")
    fft_udp_host: str = os.getenv("FFT_UDP_HOST", "192.168.100.145")
    fft_udp_port: int = _env_int("FFT_UDP_PORT", 12345)
    fft_stream_enabled: bool = _env_bool("FFT_STREAM_ENABLED", True)
    quiet_hours_start: int = _env_int("QUIET_HOURS_START", 23)
    quiet_hours_end: int = _env_int("QUIET_HOURS_END", 7)
    history_turns: int = _env_int("BRAIN_HISTORY_TURNS", 24)
    memory_limit: int = _env_int("BRAIN_MEMORY_LIMIT", 20)
    persona_path: str = os.getenv(
        "ANNA_PERSONA_PATH",
        str(Path(__file__).resolve().parents[1] / "anna_persona.md"),
    )
    user_profile_path: str = os.getenv("USER_PROFILE_PATH", "./data/user_profile.md")
    sqlite_path: str = os.getenv("SQLITE_PATH", "./data/room_brain.db")
    voice_cache_dir: str = os.getenv("VOICE_CACHE_DIR", "./data/voice_cache")
    pc_tools_path: str = os.getenv("PC_TOOLS_PATH", "./data/pc_tools.json")
    inventory_snapshot_path: str = os.getenv("INVENTORY_SNAPSHOT_PATH", "./data/inventory_snapshot.json")
    desktop_settings_path: str = os.getenv("DESKTOP_SETTINGS_PATH", "./data/desktop_settings.json")
    persona_backup_dir: str = os.getenv("PERSONA_BACKUP_DIR", "./data/backups")
    pwa_static_dir: str = os.getenv(
        "PWA_STATIC_DIR",
        str(Path(__file__).resolve().parents[3] / "ee-lab-pwa"),
    )
    desktop_ui_dir: str = os.getenv(
        "DESKTOP_UI_DIR",
        str(Path(__file__).resolve().parents[2] / "desktop_ui"),
    )
    avatar_dir: str = os.getenv(
        "AVATAR_DIR",
        str(Path(__file__).resolve().parents[2] / "data" / "avatar"),
    )
    audit_log_max_rows: int = _env_int("AUDIT_LOG_MAX_ROWS", 500)
    desktop_bootstrap_nonce: str = os.getenv("ANNA_DESKTOP_NONCE", "")
    desktop_nonce_file: str = os.getenv(
        "ANNA_DESKTOP_NONCE_FILE",
        str(Path(__file__).resolve().parents[2] / "data" / ".desktop_nonce"),
    )
    global_hotkey: str = os.getenv("ANNA_GLOBAL_HOTKEY", "alt+space")
    close_to_tray: bool = _env_bool("ANNA_CLOSE_TO_TRAY", True)
    start_minimized: bool = _env_bool("ANNA_START_MINIMIZED", False)


# Matches bedlight/include/AppTypes.h SleepDetectState values where audio must stay muted
SLEEP_LOCKED_STATES = frozenset({"PRE_SLEEP", "SLEEPING", "2", "3"})
