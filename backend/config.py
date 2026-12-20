"""Settings, read once from environment variables (and backend/.env when present)."""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

REGION = os.getenv("AWS_REGION", "ap-south-1")
# Locally we use the `aws login` profile. On EC2/containers leave it unset so the IAM role is used.
PROFILE = os.getenv("AWS_PROFILE") or None
BUCKET = os.environ.get("BUCKET", "")
TABLE = os.getenv("TABLE", "recipes")

# This project may only use India inference profiles (global.* are refused).
VISION_MODEL_ID = os.getenv("VISION_MODEL_ID", "in.anthropic.claude-haiku-5-5")
WRITER_MODEL_ID = os.getenv("WRITER_MODEL_ID", "in.anthropic.claude-sonnet-5")

# One code (e.g. "hi-IN") = single-language job; several ("hi-IN,en-IN") = multi-language identification.
TRANSCRIBE_LANGUAGES = [x.strip() for x in os.getenv("TRANSCRIBE_LANGUAGES", "hi-IN").split(",") if x.strip()]

ALLOWED_ORIGINS = [x.strip() for x in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if x.strip()]

# Cost / latency guards: at most MAX_MOMENTS moments, 2 frames each.
MAX_MOMENTS = int(os.getenv("MAX_MOMENTS", "20"))
FRAME_WIDTH = int(os.getenv("FRAME_WIDTH", "640"))
# Folder holding ffmpeg/ffprobe if they are not on PATH (e.g. right after a winget install).
FFMPEG_DIR = os.getenv("FFMPEG_DIR", "")
WORK_DIR = Path(os.getenv("WORK_DIR", Path(__file__).parent / "work"))
