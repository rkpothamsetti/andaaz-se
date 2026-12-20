"""Thin wrappers around S3 and DynamoDB.

Layout in S3, per job:
    {jobId}/video.mp4        uploaded by the browser (presigned PUT)
    {jobId}/audio.wav        ffmpeg output, input for Transcribe
    {jobId}/transcript.json  Transcribe output
    {jobId}/moments.json     speech segments + frame keys
    {jobId}/frames/*.jpg     frames sent to the vision model
"""
import json
import time
import uuid
from decimal import Decimal
from pathlib import Path

import boto3
from botocore.config import Config

import config

session = boto3.Session(profile_name=config.PROFILE, region_name=config.REGION)
_cfg = Config(retries={"max_attempts": 5, "mode": "adaptive"}, signature_version="s3v4")
s3 = session.client("s3", config=_cfg, endpoint_url=f"https://s3.{config.REGION}.amazonaws.com")
table = session.resource("dynamodb").Table(config.TABLE)


def video_key(job_id: str) -> str:
    return f"{job_id}/video.mp4"


# ---------- jobs (DynamoDB) ----------

def create_job(filename: str = "") -> str:
    job_id = uuid.uuid4().hex[:12]
    now = int(time.time())
    table.put_item(Item={"jobId": job_id, "status": "WAITING_FOR_UPLOAD", "filename": filename,
                         "createdAt": now, "updatedAt": now})
    return job_id


def update_job(job_id: str, status: str | None = None, **fields) -> None:
    """Set status and/or arbitrary fields. Dicts/lists are stored as JSON strings (avoids Decimal issues)."""
    if status:
        fields["status"] = status
    fields["updatedAt"] = int(time.time())
    names, values, sets = {}, {}, []
    for i, (k, v) in enumerate(fields.items()):
        if isinstance(v, (dict, list)):
            v = json.dumps(v, ensure_ascii=False)
        elif isinstance(v, float):
            v = Decimal(str(v))
        names[f"#k{i}"] = k
        values[f":v{i}"] = v
        sets.append(f"#k{i} = :v{i}")
    table.update_item(Key={"jobId": job_id}, UpdateExpression="SET " + ", ".join(sets),
                      ExpressionAttributeNames=names, ExpressionAttributeValues=values)


def get_job(job_id: str) -> dict | None:
    item = table.get_item(Key={"jobId": job_id}).get("Item")
    if not item:
        return None
    for k in ("recipe",):
        if isinstance(item.get(k), str):
            item[k] = json.loads(item[k])
    return {k: (float(v) if isinstance(v, Decimal) and v % 1 else int(v) if isinstance(v, Decimal) else v)
            for k, v in item.items()}


# ---------- files (S3) ----------

def presign_put(key: str, content_type: str = "video/mp4", expires: int = 3600) -> str:
    return s3.generate_presigned_url("put_object", ExpiresIn=expires,
                                     Params={"Bucket": config.BUCKET, "Key": key, "ContentType": content_type})


def presign_get(key: str, expires: int = 6 * 3600) -> str:
    return s3.generate_presigned_url("get_object", ExpiresIn=expires, Params={"Bucket": config.BUCKET, "Key": key})


def upload_file(path: Path, key: str, content_type: str | None = None) -> None:
    extra = {"ContentType": content_type} if content_type else None
    s3.upload_file(str(path), config.BUCKET, key, ExtraArgs=extra)


def download_file(key: str, path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    s3.download_file(config.BUCKET, key, str(path))
    return path


def put_json(key: str, data) -> None:
    s3.put_object(Bucket=config.BUCKET, Key=key, ContentType="application/json",
                  Body=json.dumps(data, ensure_ascii=False, indent=2).encode("utf-8"))


def get_json(key: str):
    return json.loads(s3.get_object(Bucket=config.BUCKET, Key=key)["Body"].read())


def get_bytes(key: str) -> bytes:
    return s3.get_object(Bucket=config.BUCKET, Key=key)["Body"].read()


def exists(key: str) -> bool:
    try:
        s3.head_object(Bucket=config.BUCKET, Key=key)
        return True
    except s3.exceptions.ClientError:
        return False
