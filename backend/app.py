"""Andaaz Se API.

POST /upload-url        -> {jobId, uploadUrl}   browser PUTs the video straight to S3
POST /process/{jobId}   -> starts the pipeline in the background
GET  /recipe/{jobId}    -> {status, recipe?, videoUrl?, error?}   poll this
GET  /health
Run:  uvicorn app:app --reload --port 8000
"""
import os

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import config
import store
from pipeline import run

app = FastAPI(title="Andaaz Se")
app.add_middleware(CORSMiddleware, allow_origins=config.ALLOWED_ORIGINS, allow_origin_regex=r"https://.*\.amplifyapp\.com",
                   allow_methods=["*"], allow_headers=["*"])

ALLOWED_TYPES = {"video/mp4", "video/quicktime", "video/webm"}
BUSY = {"EXTRACTING", "TRANSCRIBING", "FINDING_MOMENTS", "WATCHING", "WRITING"}


class UploadRequest(BaseModel):
    filename: str = "video.mp4"
    contentType: str = "video/mp4"


@app.get("/health")
def health():
    return {"ok": True, "region": config.REGION, "mock": os.getenv("MOCK_AI") == "1"}


@app.post("/upload-url")
def upload_url(req: UploadRequest):
    if req.contentType not in ALLOWED_TYPES:
        raise HTTPException(400, f"unsupported type {req.contentType}; use mp4, mov or webm")
    job_id = store.create_job(req.filename)
    return {"jobId": job_id, "uploadUrl": store.presign_put(store.video_key(job_id), req.contentType)}


@app.post("/process/{job_id}")
def process(job_id: str, bg: BackgroundTasks):
    job = store.get_job(job_id)
    if not job:
        raise HTTPException(404, "unknown job")
    if job["status"] in BUSY:
        return {"jobId": job_id, "status": job["status"]}
    if not store.exists(store.video_key(job_id)):
        raise HTTPException(400, "video not uploaded yet")
    store.update_job(job_id, "UPLOADED")
    bg.add_task(_safe_process, job_id)
    return {"jobId": job_id, "status": "UPLOADED"}


def _safe_process(job_id: str):
    try:
        run.process(job_id)
    except Exception:
        pass  # already recorded as FAILED in DynamoDB


@app.get("/recipe/{job_id}")
def recipe(job_id: str):
    job = store.get_job(job_id)
    if not job:
        raise HTTPException(404, "unknown job")
    out = {k: job.get(k) for k in ("jobId", "status", "error", "duration", "filename", "momentCount", "seconds", "mock")}
    if job.get("recipe"):
        out["recipe"] = job["recipe"]
    if job["status"] != "WAITING_FOR_UPLOAD":
        out["videoUrl"] = store.presign_get(store.video_key(job_id))
    return out
