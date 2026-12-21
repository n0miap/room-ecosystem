from contextlib import closing
import os
import sqlite3
import tempfile
import unittest

from brain.app.intent_router import evaluate_audio_mute_state, is_quiet_hours_active, parse_local_intent
from brain.app.storage import init_db, voice_cache_key


class BrainCoreTests(unittest.TestCase):
    def test_quiet_hours_and_sleep_lock(self):
        self.assertTrue(is_quiet_hours_active(hour=14, sleep_state="SLEEPING"))
        self.assertTrue(is_quiet_hours_active(hour=14, sleep_state="PRE_SLEEP"))
        self.assertTrue(is_quiet_hours_active(hour=23, sleep_state="AWAKE", start_hour=23, end_hour=7))
        self.assertTrue(is_quiet_hours_active(hour=6, sleep_state="AWAKE", start_hour=23, end_hour=7))
        self.assertFalse(is_quiet_hours_active(hour=14, sleep_state="AWAKE", start_hour=23, end_hour=7))

        # Desktop PC bypasses night clock quiet hours when AWAKE, still mutes on SLEEPING / manual quiet
        self.assertEqual(
            evaluate_audio_mute_state(hour=2, sleep_state="AWAKE", ignore_clock_quiet_hours=True),
            (False, ""),
        )
        self.assertEqual(
            evaluate_audio_mute_state(hour=2, sleep_state="PRE_SLEEP", ignore_clock_quiet_hours=True),
            (True, "sleep_state"),
        )
        self.assertEqual(
            evaluate_audio_mute_state(hour=14, sleep_state="SLEEPING", ignore_clock_quiet_hours=True),
            (True, "sleep_state"),
        )
        self.assertEqual(
            evaluate_audio_mute_state(hour=14, sleep_state="AWAKE", ignore_clock_quiet_hours=True, manual_quiet_mode=True),
            (True, "manual_quiet_mode"),
        )
        self.assertEqual(
            evaluate_audio_mute_state(hour=2, sleep_state="AWAKE", ignore_clock_quiet_hours=False),
            (True, "clock_quiet_hours"),
        )
        self.assertEqual(
            evaluate_audio_mute_state(hour=2, sleep_state="SLEEPING", ignore_clock_quiet_hours=True, emergency_override=True),
            (False, ""),
        )

    def test_local_fast_intents(self):
        intent_on = parse_local_intent("Bật đèn lên giúp mình")
        self.assertIsNotNone(intent_on)
        self.assertEqual(intent_on.action, "bedlight.power")
        self.assertTrue(intent_on.params["on"])

        intent_pct = parse_local_intent("Chỉnh độ sáng 35%")
        self.assertIsNotNone(intent_pct)
        self.assertEqual(intent_pct.action, "bedlight.set_brightness")
        self.assertEqual(intent_pct.params["pct"], 35)

        intent_timer = parse_local_intent("Hẹn giờ 45 phút")
        self.assertIsNotNone(intent_timer)
        self.assertEqual(intent_timer.action, "bedlight.sleep_timer")
        self.assertEqual(intent_timer.params["minutes"], 45)

        self.assertIsNone(parse_local_intent("Hôm nay trời Sài Gòn thế nào?"))

    def test_db_init_wal_and_voice_cache_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = os.path.join(tmp, "brain.db")
            init_db(db_path)
            self.assertTrue(os.path.isfile(db_path))
            with closing(sqlite3.connect(db_path)) as conn:
                tables = {
                    row[0]
                    for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                }
            self.assertIn("telemetry_events", tables)
            self.assertIn("voice_logs", tables)
        self.assertEqual(len(voice_cache_key("Xin chào", "butler")), 24)


if __name__ == "__main__":
    unittest.main()
