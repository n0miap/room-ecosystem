import os
import sys
import unittest

TTS_WORKER_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "tts_worker"))
if TTS_WORKER_DIR not in sys.path:
    sys.path.insert(0, TTS_WORKER_DIR)

from build_makeine_anna_dataset import episode_slug_from_name  # noqa: E402
from makeine_ass_parser import (  # noqa: E402
    parse_ass_solo_anna,
    select_audio_stream,
    select_subtitle_stream,
)


SAMPLE_ASS = """[Script Info]
Title: Ep 1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:05.00,0:00:07.50,Loser_Signs_1080p,Episode title,0,0,0,,Ep Title
Dialogue: 0,0:00:10.00,0:00:12.00,GJM_Main_1080p,Anna,0,0,0,,{\\pos(100,200)}Drawn sign by mistake
Dialogue: 0,0:00:15.00,0:00:17.00,GJM_Main_1080p,Anna,0,0,0,,Nukumizu-kun!
Dialogue: 0,0:00:17.20,0:00:19.00,GJM_Main_1080p,Anna,0,0,0,,Wait up for me!
Dialogue: 0,0:00:20.00,0:00:22.00,GJM_Main_1080p,Anna,0,0,0,,Talking overlapping Nukumizu
Dialogue: 0,0:00:21.50,0:00:24.00,GJM_Main_1080p,Nukumizu,0,0,0,,Non-Anna line overlaps interior
Dialogue: 0,0:00:24.00,0:00:26.00,GJM_Main_1080p,Anna,0,0,0,,Snapped back-to-back solo line
Dialogue: 0,0:00:30.00,0:00:32.00,GJM_Overlap_1080p,Anna,0,0,0,,Overlapping style line
Dialogue: 0,0:00:35.00,0:00:35.40,GJM_Main_1080p,Anna,0,0,0,,Too short
Dialogue: 0,0:00:40.00,0:00:41.50,GJM_Main_1080p,Anna,0,0,0,,Line before unattributed dialogue
Dialogue: 0,0:00:41.00,0:00:43.00,GJM_Main_1080p,,0,0,0,,Unattributed speaker overlaps Anna
Dialogue: 0,0:00:50.00,0:00:52.00,GJM_Main_1080p,Yanami Anna,0,0,0,,Clean second solo line!
Dialogue: 0,0:01:00.00,0:01:03.00,Loser_ED01_1080p,Anna,0,0,0,,{\\p1}m 0 0 l 10 10
"""


class AnnaDatasetParserTests(unittest.TestCase):
    def test_parse_ass_solo_anna_filters_and_merges(self):
        segments, stats = parse_ass_solo_anna(SAMPLE_ASS, episode_duration=120.0)
        # Expect:
        # 1) 15.00-17.00 + 17.20-19.00 merged (gap 0.20 <= 0.35), padded +-0.05 -> [14.95, 19.05]
        # 2) 24.00-26.00 snapped right after 21.50-24.00 -> start clamped to 24.00, end padded -> [24.00, 26.05]
        # 3) 50.00-52.00 padded +-0.05 -> [49.95, 52.05]
        self.assertEqual(len(segments), 3)
        self.assertAlmostEqual(segments[0]["start_s"], 14.95, places=2)
        self.assertAlmostEqual(segments[0]["end_s"], 19.05, places=2)
        self.assertAlmostEqual(segments[1]["start_s"], 24.00, places=2)
        self.assertAlmostEqual(segments[1]["end_s"], 26.05, places=2)
        self.assertAlmostEqual(segments[2]["start_s"], 49.95, places=2)
        self.assertAlmostEqual(segments[2]["end_s"], 52.05, places=2)

        self.assertEqual(stats["dropped_non_dialogue"], 3)
        self.assertEqual(stats["dropped_overlap"], 3)
        self.assertEqual(stats["dropped_short_or_long"], 1)

    def test_select_streams_ignores_commentary_and_picks_best_sub(self):
        streams = [
            {"index": 0, "codec_type": "video", "codec_name": "h264", "tags": {}},
            {
                "index": 1,
                "codec_type": "audio",
                "codec_name": "flac",
                "tags": {"language": "jpn", "title": "Commentary / FLAC / 2.0"},
            },
            {
                "index": 2,
                "codec_type": "audio",
                "codec_name": "flac",
                "tags": {"language": "jpn", "title": "Japanese / FLAC / 2.0"},
            },
            {
                "index": 3,
                "codec_type": "audio",
                "codec_name": "eac3",
                "tags": {"language": "eng", "title": "English"},
            },
            {
                "index": 4,
                "codec_type": "subtitle",
                "codec_name": "ass",
                "tags": {"language": "vie", "title": "Vietnamese / GCD"},
            },
            {
                "index": 6,
                "codec_type": "subtitle",
                "codec_name": "ass",
                "tags": {"language": "eng", "title": "English / Muri"},
            },
        ]
        audio = select_audio_stream(streams)
        self.assertIsNotNone(audio)
        self.assertEqual(audio["index"], 2)

        ass_map = {
            4: "Dialogue: 0,0:00:10.00,0:00:12.00,Default,Anna,0,0,0,,Line 1\n",
            6: SAMPLE_ASS,
        }
        sub, segs, _ = select_subtitle_stream(streams, ass_map, episode_duration=120.0)
        self.assertIsNotNone(sub)
        self.assertEqual(sub["index"], 6)
        self.assertEqual(len(segs), 3)

    def test_top_style_unanchored_and_strict_anna_actor(self):
        ass = """[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:10.00,0:00:12.00,GJM_Main_Top_1080p,Lemon,0,0,0,,Simultaneous top speaker
Dialogue: 0,0:00:10.50,0:00:12.50,GJM_Main_1080p,Anna,0,0,0,,Should be dropped by Top speaker
Dialogue: 0,0:00:20.00,0:00:22.00,GJM_Main_Top_1080p,Anna,0,0,0,,Solo Anna on Top style
Dialogue: 0,0:00:30.00,0:00:32.00,GJM_Main_1080p,Anna & Lemon,0,0,0,,Unison group shout
Dialogue: 0,0:00:30.20,0:00:32.20,GJM_Main_1080p,Anna,0,0,0,,Overlaps ensemble line
Dialogue: 0,0:00:40.00,0:00:42.00,GJM_Main_1080p,Anna (off-screen),0,0,0,,Valid parenthetical solo
"""
        segs, stats = parse_ass_solo_anna(ass, episode_duration=100.0)
        self.assertEqual(len(segs), 2)
        self.assertAlmostEqual(segs[0]["start_s"], 19.95, places=2)
        self.assertAlmostEqual(segs[1]["start_s"], 39.95, places=2)
        self.assertEqual(stats["raw_anna_lines"], 4)
        self.assertEqual(stats["dropped_overlap"], 2)

    def test_episode_slug_from_name_patterns_and_hash(self):
        self.assertEqual(episode_slug_from_name("Makeine.S01E03.1080p.mkv"), "ep03")
        self.assertEqual(episode_slug_from_name("[GCD] Make Heroine - 05 (BD x264 1080p).mkv"), "ep05")
        slug_a = episode_slug_from_name("Makeine_Special_Compilation_PartA_BD.mkv")
        slug_b = episode_slug_from_name("Makeine_Special_Compilation_PartB_BD.mkv")
        self.assertNotEqual(slug_a, slug_b)


if __name__ == "__main__":
    unittest.main()
