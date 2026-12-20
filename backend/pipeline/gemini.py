"""AI_PROVIDER=gemini: Google Gemini watches the whole video (pictures + Hindi audio) in one request
and returns the recipe JSON with timestamps. Replaces Transcribe + frames + Bedrock while those
AWS services are unavailable on this project. No ffmpeg needed, so it runs fine on Lambda.

The output is checked with the same validator as the Bedrock agent; if it fails, Gemini gets
the list of problems and one chance to fix them.
"""
import json
import os
import time
from pathlib import Path

from google import genai
from google.genai import types

import store
from pipeline.recipe_check import _parse_json, validate

# Tried in order; on overload (503) or rate limit (429) we fall back to the next model.
MODELS = [m.strip() for m in os.getenv("GEMINI_MODEL", "gemini-3.5-flash,gemini-2.5-flash").split(",") if m.strip()]

PROMPT = """You are watching a home-cooking video from an Indian kitchen. The cook speaks Hindi or Hinglish
and cooks "andaaz se" (by feel), often without measuring. Turn it into a recipe that a nervous first-time cook
can follow. Use BOTH what the cook says and what the camera shows.

Rules:
- Only include steps and ingredients supported by the video. Never invent.
- Steps are short, imperative, beginner-level, in order. Skip chit-chat.
- Every step has "timestamp": the second (a number, e.g. 72.5) where that step starts in the video,
  and "end_timestamp" where it ends. Be precise; users click these to watch.
- visual_cue tells a beginner how to know the step is done ("semolina turns light golden and smells nutty").
  Keep the cook's unmeasured cues like "jab tak rang badal jaye" here, translated and made concrete.
- dadi_says: the cook's own words for that step, in Roman Hinglish (short quote).
- For every vague amount ("thoda sa", "ek mutthi", "chutki bhar", "andaaz se", "itna"): keep original_phrase,
  estimate "amount" in standard units (tsp, tbsp, cup, g, ml, pieces) from the hand, spoon or container you see,
  and set confidence: "high" if clearly shown or said, "medium" if estimated from a clear view, "low" if the
  video does not clearly show it. Set the ingredient's "timestamp" to the second the amount is shown or said.
- List anything important that is unclear (heat level, a quantity, a missing step) in "uncertainties".
- Write everything except dadi_says and title_local in English.

Return ONLY this JSON:
{
  "title": "Suji ka Halwa", "title_local": "सूजी का हलवा", "summary": "one line",
  "servings": "2-3", "total_time_minutes": 20,
  "ingredients": [{"name": "ghee", "amount": "about 3 tbsp", "original_phrase": "thoda sa ghee" or null,
                   "confidence": "high|medium|low", "timestamp": 12.5, "note": "optional or null"}],
  "steps": [{"n": 1, "instruction": "...", "visual_cue": "..." or null, "heat": "low|medium|high|off|unknown",
             "timestamp": 12.5, "end_timestamp": 30.0, "dadi_says": "..." or null, "tip": "..." or null}],
  "tips": ["..."], "uncertainties": ["..."],
  "transcript": [{"t": 3.0, "said": "what she said, Roman Hinglish", "english": "translation"}]
}"""


def _client() -> genai.Client:
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise RuntimeError("GEMINI_API_KEY is not set")
    return genai.Client(api_key=key)


def _upload(client: genai.Client, video: Path, mime: str):
    f = client.files.upload(file=str(video), config={"mime_type": mime})
    deadline = time.time() + 300
    while f.state and f.state.name == "PROCESSING":
        if time.time() > deadline:
            raise TimeoutError("Gemini took too long to process the video")
        time.sleep(3)
        f = client.files.get(name=f.name)
    if f.state and f.state.name == "FAILED":
        raise RuntimeError("Gemini could not read this video")
    return f


RETRYABLE = {404, 429, 500, 503}  # 404 = model not available to this key


def _generate(client: genai.Client, model: str, contents):
    return client.models.generate_content(
        model=model, contents=contents,
        config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.3,
                                           max_output_tokens=16000),
    )


def _ask(client: genai.Client, contents) -> str:
    """Try each model in MODELS (one retry each for overload); first success wins."""
    errors = []
    for model in MODELS:
        for attempt in range(2):
            try:
                resp = _generate(client, model, contents)
            except Exception as e:  # google.genai.errors.APIError carries .code
                code = getattr(e, "code", None)
                if code not in RETRYABLE:
                    raise
                errors.append(f"{model}: {code}")
                if code == 404:
                    break
                time.sleep(4)
                continue
            if not resp.text:
                reason = resp.candidates[0].finish_reason if resp.candidates else "none"
                raise RuntimeError(f"Gemini returned no text (finish reason: {reason})")
            print(f"gemini model used: {model}")
            return resp.text
    raise RuntimeError("All Gemini models are busy right now, please try again: " + "; ".join(errors))


def recipe_from_video(job_id: str, video: Path, duration: float | None, mime: str = "video/mp4",
                      on_watching=lambda: None) -> dict:
    client = _client()
    f = _upload(client, video, mime)
    on_watching()
    try:
        text = _ask(client, [f, PROMPT])
        recipe = _parse_json(text)
        errs = validate(recipe, duration)
        if errs:
            fix = ("Your previous answer had these problems:\n- " + "\n- ".join(errs) +
                   "\n\nPrevious answer:\n" + text + "\n\nReturn the corrected JSON only.")
            text = _ask(client, [f, PROMPT, fix])
            recipe = _parse_json(text)
            errs = validate(recipe, duration)
            if errs:
                raise RuntimeError("recipe invalid: " + "; ".join(errs))
    finally:
        try:
            client.files.delete(name=f.name)
        except Exception:
            pass
    transcript = recipe.pop("transcript", None)
    if transcript:
        store.put_json(f"{job_id}/transcript_gemini.json", transcript)
    store.put_json(f"{job_id}/recipe.json", recipe)
    return recipe
