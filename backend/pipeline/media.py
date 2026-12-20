"""ffmpeg helpers: audio for Transcribe, still frames for the vision model."""
import json
import shutil
import subprocess
from pathlib import Path

import config


def _bin(name: str) -> str:
    path = shutil.which(name, path=config.FFMPEG_DIR) if config.FFMPEG_DIR else None
    path = path or shutil.which(name)
    if not path:
        raise RuntimeError(f"{name} not found on PATH. Install ffmpeg (Windows: winget install Gyan.FFmpeg).")
    return path


def _run(args: list[str]) -> str:
    proc = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        raise RuntimeError(f"{Path(args[0]).name} failed: {proc.stderr[-800:]}")
    return proc.stdout


def duration_seconds(video: Path) -> float:
    out = _run([_bin("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "json", str(video)])
    return float(json.loads(out)["format"]["duration"])


def extract_audio(video: Path, out: Path) -> Path:
    """Mono 16 kHz WAV: what Transcribe handles best for speech."""
    _run([_bin("ffmpeg"), "-y", "-i", str(video), "-vn", "-ac", "1", "-ar", "16000", str(out)])
    return out


def extract_frame(video: Path, t: float, out: Path) -> Path:
    """One JPEG at time t (seconds). -ss before -i = fast keyframe seek, accurate enough here."""
    out.parent.mkdir(parents=True, exist_ok=True)
    _run([_bin("ffmpeg"), "-y", "-ss", f"{max(t, 0):.2f}", "-i", str(video), "-frames:v", "1",
          "-vf", f"scale={config.FRAME_WIDTH}:-2", "-q:v", "4", str(out)])
    return out
