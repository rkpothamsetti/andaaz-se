"""End-to-end processing for one job. Status flow in DynamoDB:

UPLOADED -> EXTRACTING -> TRANSCRIBING -> FINDING_MOMENTS -> WATCHING -> WRITING -> DONE  (or FAILED)

AI_PROVIDER picks the AI step:
    gemini   Google Gemini watches the whole video (no ffmpeg; used on Lambda)
    bedrock  ffmpeg + Amazon Transcribe + Claude on Bedrock + Strands agent
    mock     sample recipe, no AI calls (UI testing)

CLI for testing without the frontend:
    python -m pipeline.run path/to/video.mp4      # uploads, processes, prints the recipe
    python -m pipeline.run --job <jobId>          # re-process an uploaded job
"""
import json
import os
import sys
import time
import traceback
from pathlib import Path

import config
import store
from pipeline import media

PROVIDER = "mock" if os.getenv("MOCK_AI") == "1" else os.getenv("AI_PROVIDER", "gemini").lower()


def process(job_id: str) -> dict:
    t0 = time.time()
    work = config.WORK_DIR / job_id
    work.mkdir(parents=True, exist_ok=True)
    try:
        store.update_job(job_id, "EXTRACTING")
        video = store.download_file(store.video_key(job_id), work / "video.mp4")
        try:
            duration = media.duration_seconds(video)
        except RuntimeError:
            duration = None  # no ffprobe (e.g. on Lambda); the frontend reads the length from the player
        if duration:
            store.update_job(job_id, duration=round(duration, 2))

        if PROVIDER == "mock":
            return _mock(job_id, duration or 180.0, t0)
        if PROVIDER == "gemini":
            recipe = _gemini(job_id, video, duration)
        else:
            recipe = _bedrock(job_id, video, duration)
        store.update_job(job_id, "DONE", recipe=recipe, seconds=int(time.time() - t0), provider=PROVIDER, mock=False)
        return recipe
    except Exception as e:
        traceback.print_exc()
        store.update_job(job_id, "FAILED", error=f"{type(e).__name__}: {e}"[:1000])
        raise


def _gemini(job_id: str, video: Path, duration: float | None) -> dict:
    from pipeline import gemini
    store.update_job(job_id, "TRANSCRIBING")  # Gemini is ingesting the video + audio
    return gemini.recipe_from_video(job_id, video, duration,
                                    on_watching=lambda: store.update_job(job_id, "WATCHING"))


def _bedrock(job_id: str, video: Path, duration: float | None) -> dict:
    from pipeline import agent, moments, transcribe
    audio = media.extract_audio(video, video.parent / "audio.wav")
    store.upload_file(audio, f"{job_id}/audio.wav", "audio/wav")

    store.update_job(job_id, "TRANSCRIBING")
    words = transcribe.run(job_id)

    store.update_job(job_id, "FINDING_MOMENTS", wordCount=len(words))
    ms = moments.build(job_id, video, words)

    store.update_job(job_id, "WATCHING", momentCount=len(ms))
    described = agent.watch(job_id, ms)

    store.update_job(job_id, "WRITING")
    return agent.write(job_id, described, duration)


def _mock(job_id: str, duration: float, t0: float) -> dict:
    """MOCK_AI=1: skip Transcribe + Bedrock and save a sample recipe scaled to this video's length.
    Lets the upload flow and UI be built/tested while AWS AI services are unavailable."""
    recipe = json.loads((Path(__file__).parent.parent / "fixtures" / "sample_recipe.json").read_text("utf-8"))
    scale = duration / recipe.pop("_source_duration")
    for item in recipe["ingredients"] + recipe["steps"]:
        for k in ("timestamp", "end_timestamp"):
            if isinstance(item.get(k), (int, float)):
                item[k] = round(item[k] * scale, 1)
    for status in ("TRANSCRIBING", "FINDING_MOMENTS", "WATCHING", "WRITING"):
        store.update_job(job_id, status, duration=round(duration, 2))
        time.sleep(1.5)
    store.update_job(job_id, "DONE", recipe=recipe, seconds=int(time.time() - t0), mock=True)
    return recipe


def main(argv: list[str]) -> None:
    if len(argv) >= 2 and argv[0] == "--job":
        job_id = argv[1]
    elif argv:
        path = Path(argv[0])
        job_id = store.create_job(path.name)
        print(f"jobId={job_id}  uploading {path.name} ...")
        store.upload_file(path, store.video_key(job_id), "video/mp4")
        store.update_job(job_id, "UPLOADED")
    else:
        print(__doc__)
        return
    recipe = process(job_id)
    print(json.dumps(recipe, ensure_ascii=False, indent=2))
    print(f"\njobId={job_id}")


if __name__ == "__main__":
    main(sys.argv[1:])
