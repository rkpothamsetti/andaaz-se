"""Pair what the cook says with what the camera shows at that second.

A "moment" = one spoken segment + 2 frames (middle and end of the segment):
    {"i": 3, "start": 41.2, "end": 47.9, "text": "...", "frames": ["job/frames/m03_a.jpg", ...]}
"""
from pathlib import Path

import config
import store
from pipeline import media

PAUSE = 0.8          # a silence this long ends a segment
MAX_LEN = 14.0       # never let one segment run longer than this (seconds)
MIN_LEN = 2.5        # segments shorter than this get merged into a neighbour
SENTENCE_END = ("।", ".", "?", "!", "|")


def segment(words: list[dict]) -> list[dict]:
    segs: list[dict] = []
    cur: list[dict] = []
    for w in words:
        if cur and (w["start"] - cur[-1]["end"] > PAUSE or w["end"] - cur[0]["start"] > MAX_LEN):
            segs.append(cur)
            cur = []
        cur.append(w)
        if w["w"].endswith(SENTENCE_END) and w["end"] - cur[0]["start"] >= MIN_LEN:
            segs.append(cur)
            cur = []
    if cur:
        segs.append(cur)

    merged: list[list[dict]] = []
    for s in segs:
        if merged and (s[-1]["end"] - s[0]["start"] < MIN_LEN) and (s[-1]["end"] - merged[-1][0]["start"] <= MAX_LEN):
            merged[-1].extend(s)
        else:
            merged.append(s)
    return [{"start": s[0]["start"], "end": s[-1]["end"], "text": " ".join(w["w"] for w in s)} for s in merged]


def cap(segs: list[dict], limit: int) -> list[dict]:
    """Merge the shortest adjacent pair until we are under the limit (keeps cost bounded)."""
    segs = [dict(s) for s in segs]
    while len(segs) > limit:
        i = min(range(len(segs) - 1), key=lambda k: segs[k + 1]["end"] - segs[k]["start"])
        a, b = segs[i], segs.pop(i + 1)
        a.update(end=b["end"], text=f'{a["text"]} {b["text"]}')
    return segs


def fill_silent_gaps(segs: list[dict], duration: float, gap: float = 20.0) -> list[dict]:
    """Cooks often work silently. Add a speechless moment for long gaps so the camera still gets a look."""
    out, prev_end = [], 0.0
    for s in segs + [{"start": duration, "end": duration, "text": None}]:
        if s["start"] - prev_end >= gap:
            # one camera-only moment per ~15 s of silence
            lo, hi = prev_end + 1, s["start"] - 1
            n = max(1, round((hi - lo) / 15))
            step = (hi - lo) / n
            out += [{"start": round(lo + k * step, 2), "end": round(lo + (k + 1) * step, 2), "text": ""}
                    for k in range(n)]
        if s["text"] is not None:
            out.append(s)
            prev_end = s["end"]
    return out


def build(job_id: str, video: Path, words: list[dict]) -> list[dict]:
    duration = media.duration_seconds(video)
    segs = fill_silent_gaps(segment(words), duration)
    segs = cap(segs, config.MAX_MOMENTS)
    frames_dir = config.WORK_DIR / job_id / "frames"
    moments = []
    for i, s in enumerate(segs):
        times = {"a": (s["start"] + s["end"]) / 2, "b": max(s["end"] - 0.3, s["start"])}
        keys = []
        for tag, t in times.items():
            local = media.extract_frame(video, min(t, duration - 0.1), frames_dir / f"m{i:02d}_{tag}.jpg")
            key = f"{job_id}/frames/{local.name}"
            store.upload_file(local, key, "image/jpeg")
            keys.append(key)
        moments.append({"i": i, "start": round(s["start"], 2), "end": round(s["end"], 2),
                        "text": s["text"], "frames": keys})
    store.put_json(f"{job_id}/moments.json", moments)
    return moments
