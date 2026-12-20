"""Check the Gemini key in backend/.env works and list usable video-capable models (key never printed)."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import config  # noqa: E402,F401  (loads .env)
from google import genai  # noqa: E402

client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
names = [m.name for m in client.models.list() if "generateContent" in (m.supported_actions or [])]
print("\n".join(n for n in names if "gemini" in n and "embed" not in n))
