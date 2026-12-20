"""Two stages on Amazon Bedrock.

6a  WATCH  — per moment, a fast vision model looks at 2 frames + what was said and returns
             a small JSON description (action, ingredients seen, visual cue, amount estimate).
6b  WRITE  — a Strands agent (Claude Sonnet) reads the described moments through a tool and
             saves a first-timer recipe through another tool. The save tool validates the
             recipe and returns errors, so the agent fixes its own mistakes.
"""
import json
import re
from concurrent.futures import ThreadPoolExecutor

from strands import Agent, tool
from strands.models import BedrockModel

import config
import store

bedrock = store.session.client("bedrock-runtime")

# ---------------------------------------------------------------- 6a: watch

VISION_PROMPT = """You are watching one moment of a home-cooking video from an Indian kitchen.
The cook speaks Hindi or Hinglish. Transcription below may contain mistakes (Devanagari or Roman).

What the cook said in this moment (may be empty if silent):
\"\"\"{text}\"\"\"
Context — said just before: \"\"\"{prev}\"\"\"   just after: \"\"\"{next}\"\"\"

The two images are frames from the middle and the end of this moment.

Describe ONLY what is visible or clearly said. Do not invent steps.
If the cook uses a vague amount ("thoda sa", "ek mutthi", "chutki bhar", "andaaz se", "itna"),
estimate it from the hand, spoon, cup or container visible in the frame, in standard units
(tsp, tbsp, cup, grams, ml, pieces). If the frame does not show it, still give your best
guess but set confidence to "low".

Return ONLY a JSON object, no prose:
{{
  "clean_text": "what she said, corrected, in Roman Hinglish",
  "english": "faithful English translation",
  "action": "what the cook is doing, imperative, e.g. 'Roast semolina in ghee on low flame'",
  "ingredients_seen": ["..."],
  "ingredients_added": [{{"name": "...", "vague_phrase": "thoda sa or null", "estimate": "about 1 tbsp", "confidence": "high|medium|low", "evidence": "what in the frame supports the estimate"}}],
  "visual_cue": "how the food looks right now (colour, texture, bubbles, consistency) or null",
  "heat": "low|medium|high|off|unknown",
  "is_cooking_step": true
}}"""


def _parse_json(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError(f"no JSON in model output: {text[:200]}")
    return json.loads(m.group(0))


def describe_moment(m: dict, prev_text: str, next_text: str) -> dict:
    content = [{"text": VISION_PROMPT.format(text=m["text"] or "(silent)", prev=prev_text, next=next_text)}]
    for key in m["frames"]:
        content.append({"image": {"format": "jpeg", "source": {"bytes": store.get_bytes(key)}}})
    last_err = None
    for _ in range(2):  # one retry if the JSON is malformed
        resp = bedrock.converse(modelId=config.VISION_MODEL_ID,
                                messages=[{"role": "user", "content": content}],
                                inferenceConfig={"maxTokens": 900, "temperature": 0.2})
        try:
            desc = _parse_json(resp["output"]["message"]["content"][0]["text"])
            break
        except (ValueError, json.JSONDecodeError) as e:
            last_err = e
    else:
        desc = {"action": None, "error": str(last_err)}
    return {"i": m["i"], "start": m["start"], "end": m["end"], "said": m["text"], **desc}


def watch(job_id: str, moments: list[dict]) -> list[dict]:
    def one(idx: int) -> dict:
        prev_t = moments[idx - 1]["text"] if idx > 0 else ""
        next_t = moments[idx + 1]["text"] if idx + 1 < len(moments) else ""
        return describe_moment(moments[idx], prev_t, next_t)

    with ThreadPoolExecutor(max_workers=4) as pool:
        described = list(pool.map(one, range(len(moments))))
    store.put_json(f"{job_id}/described.json", described)
    return described


# ---------------------------------------------------------------- 6b: write

WRITER_PROMPT = """You turn a home cook's video into a recipe a nervous first-time cook can follow.
The cook is often a dadi or mom who cooks "andaaz se" (by feel) and never measures.

Use the get_moments tool to read the described moments (in time order, with timestamps in seconds),
then call save_recipe exactly once with the final recipe. If save_recipe returns errors, fix them and call it again.

Rules:
- Only include steps and ingredients supported by the moments. Never invent.
- Steps are short, imperative, beginner-level, in order. Merge moments that are one step; skip chit-chat.
- Every step gets the timestamp (seconds, number) of the moment where it starts, so the user can click to watch.
- visual_cue tells the beginner how to know the step is done ("semolina turns light golden and smells nutty").
  Keep the cook's unmeasured cues like "jab tak rang badal jaye" here, translated and made concrete.
- dadi_says: the cook's own words for that step, in Roman Hinglish (short quote).
- For every vague amount: keep original_phrase ("thoda sa ghee"), give amount as an estimate ("about 1 tbsp"),
  and set confidence. Use "low" whenever the frames did not clearly show the quantity. Set timestamp to the moment
  where the amount is shown/said so the UI can play "Watch how much".
- If something important is unclear (heat level, a missing quantity), list it in "uncertainties" honestly.

Recipe JSON shape:
{
  "title": "Suji ka Halwa", "title_local": "सूजी का हलवा", "summary": "one line",
  "servings": "2-3", "total_time_minutes": 20,
  "ingredients": [{"name": "ghee", "amount": "about 3 tbsp", "original_phrase": "thoda sa ghee" or null,
                   "confidence": "high|medium|low", "timestamp": 12.5, "note": "optional"}],
  "steps": [{"n": 1, "instruction": "...", "visual_cue": "..." or null, "heat": "low|medium|high|off|unknown",
             "timestamp": 12.5, "end_timestamp": 30.0, "dadi_says": "..." or null, "tip": "..." or null}],
  "tips": ["..."], "uncertainties": ["..."]
}"""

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


def write(job_id: str, described: list[dict], duration: float | None = None) -> dict:
    saved: dict = {}

    @tool
    def get_moments() -> str:
        """Return the described moments of the cooking video as JSON, in time order."""
        slim = [{k: v for k, v in d.items() if k not in ("said",)} for d in described]
        return json.dumps(slim, ensure_ascii=False)

    @tool
    def save_recipe(recipe: dict) -> str:
        """Validate and save the final recipe. Returns 'saved' or a list of problems to fix.

        Args:
            recipe: the complete recipe object (title, ingredients, steps, tips, uncertainties ...)
        """
        errs = validate(recipe, duration)
        if errs:
            return "NOT SAVED. Fix these and call save_recipe again:\n- " + "\n- ".join(errs)
        saved["recipe"] = recipe
        store.update_job(job_id, recipe=recipe)
        return "saved"

    model = BedrockModel(boto_session=store.session, model_id=config.WRITER_MODEL_ID,
                         max_tokens=8000, temperature=0.3)
    agent = Agent(model=model, tools=[get_moments, save_recipe], system_prompt=WRITER_PROMPT,
                  callback_handler=None)
    result = agent("Write the first-timer recipe for this cooking video.")

    if "recipe" not in saved:
        # Fallback: the model answered with JSON instead of calling the tool.
        recipe = _parse_json(str(result))
        errs = validate(recipe, duration)
        if errs:
            raise RuntimeError("recipe invalid: " + "; ".join(errs))
        store.update_job(job_id, recipe=recipe)
        saved["recipe"] = recipe
    return saved["recipe"]
