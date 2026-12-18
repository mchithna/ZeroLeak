"""ZeroLeak API Handler — POST /jobs and GET /jobs/{jobId}."""

from __future__ import annotations

import json
import os
import time
import uuid
from decimal import Decimal
from typing import Any

import boto3
from botocore.config import Config

RAW_BUCKET = os.environ["RAW_BUCKET"]
CLEAN_BUCKET = os.environ["CLEAN_BUCKET"]
TABLE_NAME = os.environ["TABLE_NAME"]
CLOUDFRONT_DOMAIN = os.environ["CLOUDFRONT_DOMAIN"]
AWS_REGION = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION") or "ap-south-1"

VALID_PRESETS = {"social", "pii", "moderate"}

# Regional endpoint avoids 307 redirects on browser/CLI PUTs to presigned URLs
s3 = boto3.client(
    "s3",
    region_name=AWS_REGION,
    endpoint_url=f"https://s3.{AWS_REGION}.amazonaws.com",
    config=Config(signature_version="s3v4"),
)
dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(TABLE_NAME)


def _response(status: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
        },
        "body": json.dumps(body, default=_json_default),
    }


def _json_default(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        if obj % 1 == 0:
            return int(obj)
        return float(obj)
    raise TypeError(f"Object of type {type(obj)} is not JSON serializable")


def _from_dynamo(item: dict[str, Any]) -> dict[str, Any]:
    """Convert DynamoDB item (with Decimals) into plain Python types."""
    return json.loads(json.dumps(item, default=_json_default))


def create_job(body: dict[str, Any]) -> dict[str, Any]:
    preset = body.get("preset", "social")
    if preset not in VALID_PRESETS:
        return _response(
            400,
            {"error": f"Invalid preset. Must be one of: {sorted(VALID_PRESETS)}"},
        )

    has_vip = bool(body.get("hasVip", False))
    content_type = body.get("contentType") or "image/jpeg"
    job_id = str(uuid.uuid4())
    now = int(time.time())

    table.put_item(
        Item={
            "jobId": job_id,
            "status": "PENDING",
            "preset": preset,
            "hasVip": has_vip,
            "createdAt": now,
            "ttl": now + 86400,
        }
    )

    upload_url = s3.generate_presigned_url(
        "put_object",
        Params={
            "Bucket": RAW_BUCKET,
            "Key": f"jobs/{job_id}.jpg",
            "ContentType": content_type,
        },
        ExpiresIn=300,
    )

    vip_upload_url = None
    if has_vip:
        vip_upload_url = s3.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": RAW_BUCKET,
                "Key": f"vip/{job_id}.jpg",
                "ContentType": content_type,
            },
            ExpiresIn=300,
        )

    return _response(
        200,
        {
            "jobId": job_id,
            "uploadUrl": upload_url,
            "vipUploadUrl": vip_upload_url,
        },
    )


def get_job(job_id: str) -> dict[str, Any]:
    result = table.get_item(Key={"jobId": job_id})
    item = result.get("Item")
    if not item:
        return _response(404, {"error": "Job not found"})

    job = _from_dynamo(item)
    status = job.get("status", "PENDING")

    response_body: dict[str, Any] = {
        "jobId": job.get("jobId"),
        "status": status,
        "preset": job.get("preset"),
        "cleanUrl": None,
        "fallbackUrl": None,
        "error": job.get("error"),
        "audit": job.get("audit"),
        "boxes": job.get("boxes"),
    }

    if status == "DONE":
        response_body["cleanUrl"] = (
            f"https://{CLOUDFRONT_DOMAIN}/clean/{job_id}.jpg"
        )
        response_body["fallbackUrl"] = s3.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": CLEAN_BUCKET,
                "Key": f"clean/{job_id}.jpg",
            },
            ExpiresIn=900,
        )

    return _response(200, response_body)


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    method = (
        event.get("requestContext", {})
        .get("http", {})
        .get("method")
        or event.get("httpMethod")
        or ""
    ).upper()
    path = event.get("rawPath") or event.get("path") or ""
    path_params = event.get("pathParameters") or {}

    try:
        if method == "POST" and path.rstrip("/").endswith("/jobs"):
            raw_body = event.get("body") or "{}"
            if event.get("isBase64Encoded"):
                import base64

                raw_body = base64.b64decode(raw_body).decode("utf-8")
            body = json.loads(raw_body) if isinstance(raw_body, str) else raw_body
            return create_job(body)

        if method == "GET" and "/jobs/" in path:
            job_id = path_params.get("jobId")
            if not job_id:
                parts = path.rstrip("/").split("/")
                job_id = parts[-1] if parts else None
            if not job_id:
                return _response(400, {"error": "Missing jobId"})
            return get_job(job_id)

        return _response(404, {"error": "Not found"})
    except Exception as exc:  # noqa: BLE001
        return _response(500, {"error": str(exc)})
