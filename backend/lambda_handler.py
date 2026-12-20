"""AWS Lambda entry point (Function URL). Same routes as app.py, no web framework needed.

POST /upload-url        -> {jobId, uploadUrl}
POST /process/{jobId}   -> invokes this same function asynchronously to run the pipeline
GET  /recipe/{jobId}    -> {status, recipe?, videoUrl?, error?}
GET  /health

CORS is configured on the Function URL itself, so responses here carry no CORS headers.
"""
import base64
import json
import os

import boto3

import config
import store

ALLOWED_TYPES = {"video/mp4", "video/quicktime", "video/webm"}
BUSY = {"EXTRACTING", "TRANSCRIBING", "FINDING_MOMENTS", "WATCHING", "WRITING"}
_lambda = boto3.client("lambda", region_name=config.REGION)


def _resp(status: int, body) -> dict:
    return {"statusCode": status, "headers": {"Content-Type": "application/json"},
            "body": json.dumps(body, ensure_ascii=False, default=str)}


def _body(event) -> dict:
    raw = event.get("body") or "{}"
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}


def handler(event, context):
    # Async self-invocation: run the pipeline for one job.
    if "process" in event:
        from pipeline import run
        try:
            run.process(event["process"])
        except Exception:
            pass  # recorded as FAILED in DynamoDB
        return {"ok": True}

    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")
    parts = [p for p in event.get("rawPath", "/").split("/") if p]

    try:
        if method == "GET" and parts == ["health"]:
            from pipeline import run
            return _resp(200, {"ok": True, "region": config.REGION, "provider": run.PROVIDER})

        if method == "POST" and parts == ["upload-url"]:
            req = _body(event)
            ctype = req.get("contentType", "video/mp4")
            if ctype not in ALLOWED_TYPES:
                return _resp(400, {"detail": f"unsupported type {ctype}; use mp4, mov or webm"})
            job_id = store.create_job(str(req.get("filename", "video.mp4"))[:200])
            return _resp(200, {"jobId": job_id, "uploadUrl": store.presign_put(store.video_key(job_id), ctype)})

        if len(parts) == 2 and parts[0] in ("process", "recipe"):
            job_id = parts[1]
            job = store.get_job(job_id)
            if not job:
                return _resp(404, {"detail": "unknown job"})

            if method == "POST" and parts[0] == "process":
                if job["status"] in BUSY:
                    return _resp(200, {"jobId": job_id, "status": job["status"]})
                if not store.exists(store.video_key(job_id)):
                    return _resp(400, {"detail": "video not uploaded yet"})
                store.update_job(job_id, "UPLOADED")
                _lambda.invoke(FunctionName=os.environ["AWS_LAMBDA_FUNCTION_NAME"], InvocationType="Event",
                               Payload=json.dumps({"process": job_id}).encode())
                return _resp(202, {"jobId": job_id, "status": "UPLOADED"})

            if method == "GET" and parts[0] == "recipe":
                out = {k: job.get(k) for k in ("jobId", "status", "error", "duration", "filename",
                                               "momentCount", "seconds", "mock", "provider")}
                if job.get("recipe"):
                    out["recipe"] = job["recipe"]
                if job["status"] != "WAITING_FOR_UPLOAD":
                    out["videoUrl"] = store.presign_get(store.video_key(job_id))
                return _resp(200, out)

        return _resp(404, {"detail": "not found"})
    except Exception as e:
        print("error:", repr(e))
        return _resp(500, {"detail": "server error"})
