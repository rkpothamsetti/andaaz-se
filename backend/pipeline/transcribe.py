"""Amazon Transcribe: Hindi/Hinglish speech -> words with start/end times."""
import time

import config
import store

transcribe = store.session.client("transcribe")


def start(job_id: str) -> str:
    name = f"andaaz-{job_id}-{int(time.time())}"
    args = dict(
        TranscriptionJobName=name,
        Media={"MediaFileUri": f"s3://{config.BUCKET}/{job_id}/audio.wav"},
        MediaFormat="wav",
        OutputBucketName=config.BUCKET,
        OutputKey=f"{job_id}/transcript.json",
    )
    langs = config.TRANSCRIBE_LANGUAGES
    if len(langs) == 1:
        args["LanguageCode"] = langs[0]
    else:
        # Picks the language per stretch of speech. Weak on mid-sentence code-switching,
        # so compare against plain hi-IN on real clips.
        args["IdentifyMultipleLanguages"] = True
        args["LanguageOptions"] = langs
    transcribe.start_transcription_job(**args)
    return name


def wait(name: str, timeout: int = 900) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        job = transcribe.get_transcription_job(TranscriptionJobName=name)["TranscriptionJob"]
        status = job["TranscriptionJobStatus"]
        if status == "COMPLETED":
            return
        if status == "FAILED":
            raise RuntimeError(f"Transcribe failed: {job.get('FailureReason')}")
        time.sleep(5)
    raise TimeoutError("Transcribe took too long")


def words(job_id: str) -> list[dict]:
    """[{w, start, end}] in time order; punctuation is glued onto the previous word."""
    data = store.get_json(f"{job_id}/transcript.json")
    out: list[dict] = []
    for item in data["results"]["items"]:
        text = item["alternatives"][0]["content"]
        if item["type"] == "punctuation":
            if out:
                out[-1]["w"] += text
            continue
        out.append({"w": text, "start": float(item["start_time"]), "end": float(item["end_time"])})
    return out


def run(job_id: str) -> list[dict]:
    wait(start(job_id))
    return words(job_id)
