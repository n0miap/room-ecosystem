"""ASS subtitle parser and MKV stream selection helpers for Makeine solo Anna extraction."""

from __future__ import annotations

import re
from typing import Any


NON_DIALOGUE_STYLE_RE = re.compile(
    r"(?<![a-z])(?:signs?|op\d*|ed\d*|song|lyrics?|typeset(?:ter)?|notes?|title|mask|kara(?:oke)?|credits?|board|phone|receipt|club)(?![a-z])",
    re.IGNORECASE,
)
SPEECH_STYLE_RE = re.compile(
    r"(?:main|default|italic|top|overlap|alt|dialogue)",
    re.IGNORECASE,
)
ASS_GRAPHIC_TAG_RE = re.compile(r"\\(?:p[1-9]\d*|pos\(|move\()", re.IGNORECASE)
ASS_TAG_STRIP_RE = re.compile(r"\{[^}]*\}")

ANNA_ACTOR_RE = re.compile(
    r"^(?:anna(?:\s+yanami)?|yanami(?:\s+anna)?)(?:\s*\([^)]*\))?$",
    re.IGNORECASE,
)


def parse_ass_time(ts: str) -> float:
    """Convert ASS timestamp H:MM:SS.cc to seconds."""
    parts = ts.strip().split(":")
    if len(parts) != 3:
        raise ValueError(f"Invalid ASS timestamp: {ts!r}")
    hours = int(parts[0])
    minutes = int(parts[1])
    seconds = float(parts[2])
    return hours * 3600.0 + minutes * 60.0 + seconds


def _is_anna_actor(actor: str) -> bool:
    norm = " ".join(actor.strip().split())
    if not norm:
        return False
    return bool(ANNA_ACTOR_RE.match(norm))


def _intervals_overlap(a_start: float, a_end: float, b_start: float, b_end: float) -> bool:
    return a_start < b_end and b_start < a_end


def _merge_intervals(intervals: list[tuple[float, float]]) -> list[tuple[float, float]]:
    if not intervals:
        return []
    ordered = sorted(intervals)
    merged = [ordered[0]]
    for start, end in ordered[1:]:
        prev_start, prev_end = merged[-1]
        if start <= prev_end:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))
    return merged


def parse_ass_solo_anna(
    ass_text: str,
    episode_duration: float | None = None,
    overlap_guard_s: float = 0.0,
    merge_gap_s: float = 0.35,
    max_merged_dur_s: float = 11.0,
    pad_s: float = 0.05,
    min_raw_dur_s: float = 1.0,
    max_raw_dur_s: float = 15.0,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse ASS events and return clean non-overlapping solo Anna intervals."""
    col_map = {"start": 1, "end": 2, "style": 3, "name": 4, "text": 9}
    in_events = False

    stats: dict[str, int] = {
        "total_dialogue_rows": 0,
        "dropped_non_dialogue": 0,
        "raw_anna_lines": 0,
        "dropped_overlap": 0,
        "dropped_short_or_long": 0,
        "solo_segments_merged": 0,
    }

    anna_candidates: list[dict[str, Any]] = []
    non_anna_intervals: list[tuple[float, float]] = []

    for raw_line in ass_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("["):
            in_events = line.lower() == "[events]"
            continue
        if in_events and line.lower().startswith("format:"):
            fields = [f.strip().lower() for f in line[7:].split(",")]
            if all(k in fields for k in ("start", "end", "style", "name", "text")):
                col_map = {k: fields.index(k) for k in ("start", "end", "style", "name", "text")}
            continue
        if not line.startswith("Dialogue:"):
            continue

        stats["total_dialogue_rows"] += 1
        max_col = max(col_map.values())
        parts = line[9:].split(",", max_col)
        if len(parts) <= max_col:
            continue

        try:
            start = parse_ass_time(parts[col_map["start"]])
            end = parse_ass_time(parts[col_map["end"]])
        except ValueError:
            continue
        if end <= start:
            continue

        style = parts[col_map["style"]].strip()
        actor = parts[col_map["name"]].strip()
        text = parts[col_map["text"]].strip()

        if NON_DIALOGUE_STYLE_RE.search(style) or ASS_GRAPHIC_TAG_RE.search(text):
            stats["dropped_non_dialogue"] += 1
            continue

        if _is_anna_actor(actor):
            stats["raw_anna_lines"] += 1
            anna_candidates.append(
                {
                    "start": start,
                    "end": end,
                    "style": style,
                    "actor": actor,
                    "text": ASS_TAG_STRIP_RE.sub("", text).replace("\\N", " ").strip(),
                }
            )
        elif actor or SPEECH_STYLE_RE.search(style):
            non_anna_intervals.append((start, end))
        else:
            stats["dropped_non_dialogue"] += 1

    non_anna_merged = _merge_intervals(non_anna_intervals)
    non_anna_guarded = [(max(0.0, s - overlap_guard_s), e + overlap_guard_s) for s, e in non_anna_merged]

    solo_anna: list[dict[str, Any]] = []
    for item in sorted(anna_candidates, key=lambda d: (d["start"], d["end"])):
        if "overlap" in item["style"].lower():
            stats["dropped_overlap"] += 1
            continue
        if any(_intervals_overlap(item["start"], item["end"], ns, ne) for ns, ne in non_anna_guarded):
            stats["dropped_overlap"] += 1
            continue
        solo_anna.append(item)

    merged_segments: list[dict[str, Any]] = []
    for item in solo_anna:
        if merged_segments:
            prev = merged_segments[-1]
            gap = item["start"] - prev["end_s"]
            candidate_dur = max(prev["end_s"], item["end"]) - prev["start_s"]
            if -0.05 <= gap <= merge_gap_s and candidate_dur <= max_merged_dur_s:
                bridge_blocked = any(
                    _intervals_overlap(prev["end_s"], item["start"], ns, ne)
                    for ns, ne in non_anna_merged
                )
                if not bridge_blocked:
                    prev["end_s"] = max(prev["end_s"], item["end"])
                    if item["text"]:
                        prev["text"] = f"{prev['text']} | {item['text']}".strip(" |")
                    continue
        merged_segments.append(
            {
                "start_s": item["start"],
                "end_s": item["end"],
                "text": item["text"],
            }
        )

    final_segments: list[dict[str, Any]] = []
    for seg in merged_segments:
        raw_dur = seg["end_s"] - seg["start_s"]
        if raw_dur < min_raw_dur_s or raw_dur > max_raw_dur_s:
            stats["dropped_short_or_long"] += 1
            continue

        padded_start = max(0.0, seg["start_s"] - pad_s)
        padded_end = seg["end_s"] + pad_s
        if episode_duration is not None and episode_duration > 0:
            padded_end = min(episode_duration, padded_end)

        # Clamp optional padding so it never crosses into a neighboring non-Anna interval
        for ns, ne in non_anna_merged:
            if ne <= seg["start_s"]:
                padded_start = max(padded_start, ne)
            if ns >= seg["end_s"]:
                padded_end = min(padded_end, ns)

        if padded_end <= padded_start:
            continue
        final_segments.append(
            {
                "start_s": round(padded_start, 3),
                "end_s": round(padded_end, 3),
                "duration_s": round(padded_end - padded_start, 3),
                "text": seg["text"],
            }
        )

    stats["solo_segments_merged"] = len(final_segments)
    return final_segments, stats


def select_audio_stream(streams: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Select the main Japanese non-commentary FLAC audio stream (fallback to best Japanese audio)."""
    audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
    best_score = -1
    best_stream = None

    for stream in audio_streams:
        tags = {str(k).lower(): str(v) for k, v in (stream.get("tags") or {}).items()}
        lang = tags.get("language", "").lower()
        title = tags.get("title", "").lower()
        codec = str(stream.get("codec_name", "")).lower()

        if "commentary" in title:
            continue

        score = 0
        if lang in {"jpn", "ja"}:
            score += 100
        elif lang in {"und", ""}:
            score += 10
        else:
            continue

        if codec == "flac":
            score += 50
        elif codec in {"pcm_s16le", "pcm_s24le", "aac", "opus"}:
            score += 20

        if "japanese" in title or "blu-ray" in title:
            score += 10

        if score > best_score:
            best_score = score
            best_stream = stream

    return best_stream


def select_subtitle_stream(
    streams: list[dict[str, Any]],
    ass_texts_by_index: dict[int, str],
    episode_duration: float | None = None,
) -> tuple[dict[str, Any] | None, list[dict[str, Any]], dict[str, int]]:
    """Inspect all ASS subtitle streams and select the one yielding the most valid solo Anna segments."""
    best_key: tuple[int, int, int] = (-1, -1, -1)
    best_stream: dict[str, Any] | None = None
    best_segments: list[dict[str, Any]] = []
    best_stats: dict[str, int] = {}

    for stream in streams:
        if stream.get("codec_type") != "subtitle" or stream.get("codec_name") != "ass":
            continue
        idx = int(stream["index"])
        ass_text = ass_texts_by_index.get(idx)
        if not ass_text:
            continue

        segments, stats = parse_ass_solo_anna(ass_text, episode_duration=episode_duration)
        tags = {str(k).lower(): str(v) for k, v in (stream.get("tags") or {}).items()}
        lang = tags.get("language", "").lower()
        lang_pref = 2 if lang == "eng" else (1 if lang == "vie" else 0)
        key = (len(segments), stats.get("raw_anna_lines", 0), lang_pref)
        if key > best_key:
            best_key = key
            best_stream = stream
            best_segments = segments
            best_stats = stats

    return best_stream, best_segments, best_stats
