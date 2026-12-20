"""Switch the deployed Lambda's AI provider, reading secrets from backend/.env (never printed).

    python scripts/set_ai_provider.py gemini     # needs GEMINI_API_KEY in backend/.env
    python scripts/set_ai_provider.py mock
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import store  # noqa: E402  (loads backend/.env, uses the andaaz profile)

FN = "andaaz-se-api"
provider = (sys.argv[1] if len(sys.argv) > 1 else "gemini").lower()
lam = store.session.client("lambda")
env = lam.get_function_configuration(FunctionName=FN)["Environment"]["Variables"]
env["AI_PROVIDER"] = provider
if provider == "gemini":
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        sys.exit("Add GEMINI_API_KEY=... to backend/.env first.")
    env["GEMINI_API_KEY"] = key
    if os.getenv("GEMINI_MODEL"):
        env["GEMINI_MODEL"] = os.environ["GEMINI_MODEL"]
lam.update_function_configuration(FunctionName=FN, Environment={"Variables": env})
lam.get_waiter("function_updated_v2").wait(FunctionName=FN)
print(f"{FN}: AI_PROVIDER={provider}" + (" (key set, length %d)" % len(env["GEMINI_API_KEY"]) if provider == "gemini" else ""))
