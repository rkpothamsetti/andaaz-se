"""Recipe JSON parsing and validation, shared by every AI provider."""
import json
import re


def _parse_json(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError(f"no JSON in model output: {text[:200]}")
    return json.loads(m.group(0))


CONF = {"high", "medium", "low"}


def validate(recipe: dict, duration: float | None) -> list[str]:
    errs = []
    for k in ("title", "ingredients", "steps"):
        if not recipe.get(k):
            errs.append(f"missing '{k}'")
    for i, ing in enumerate(recipe.get("ingredients") or []):
        if not ing.get("name") or not ing.get("amount"):
            errs.append(f"ingredients[{i}] needs name and amount")
        if ing.get("confidence") not in CONF:
            errs.append(f"ingredients[{i}].confidence must be high/medium/low")
    last = -1.0
    for i, st in enumerate(recipe.get("steps") or []):
        ts = st.get("timestamp")
        if not isinstance(ts, (int, float)):
            errs.append(f"steps[{i}].timestamp must be a number of seconds")
            continue
        if duration and not 0 <= ts <= duration + 1:
            errs.append(f"steps[{i}].timestamp {ts} is outside the video (0-{duration:.0f}s)")
        if ts < last - 1:
            errs.append(f"steps[{i}] is out of time order")
        last = ts
        if not st.get("instruction"):
            errs.append(f"steps[{i}].instruction is empty")
    return errs
