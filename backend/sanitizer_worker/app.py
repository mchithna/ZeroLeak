"""ZeroLeak Sanitizer Worker — SQS-triggered image sanitization pipeline."""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
import time
import traceback
import urllib.parse
from decimal import Decimal
from typing import Any

import boto3
from botocore.exceptions import ClientError
from PIL import Image, ImageDraw, ImageFilter, ImageOps


def to_dynamo(obj: Any) -> Any:
    """Convert floats to Decimal for DynamoDB Item compatibility."""
    return json.loads(json.dumps(obj), parse_float=Decimal)

logger = logging.getLogger()
logger.setLevel(logging.INFO)

RAW_BUCKET = os.environ["RAW_BUCKET"]
CLEAN_BUCKET = os.environ["CLEAN_BUCKET"]
TABLE_NAME = os.environ["TABLE_NAME"]
CLOUDFRONT_DOMAIN = os.environ.get("CLOUDFRONT_DOMAIN", "")

s3 = boto3.client("s3")
dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(TABLE_NAME)
rekognition = boto3.client("rekognition")
textract = boto3.client("textract")
comprehend = boto3.client("comprehend")

EMAIL_RE = re.compile(r"@", re.IGNORECASE)
AWS_KEY_RE = re.compile(r"AKIA[0-9A-Z]{16}")
API_KEY_RE = re.compile(r"sk-[A-Za-z0-9]{10,}")
LONG_NUM_RE = re.compile(r"^\d{9,16}$")
PLATE_RE = re.compile(r"^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{4,10}$")


def blur_box(img: Image.Image, bbox: dict[str, float]) -> None:
    w, h = img.size
    left = float(bbox.get("Left", 0))
    top = float(bbox.get("Top", 0))
    width = float(bbox.get("Width", 0))
    height = float(bbox.get("Height", 0))

    pad = 0.06
    x1 = max(0, int((left - pad * width) * w))
    y1 = max(0, int((top - pad * height) * h))
    x2 = min(w, int((left + width * (1 + pad)) * w))
    y2 = min(h, int((top + height * (1 + pad)) * h))
    if x2 <= x1 or y2 <= y1:
        return

    region = img.crop((x1, y1, x2, y2))
    radius = max(16, int((x2 - x1) * 0.22))
    region = region.filter(ImageFilter.GaussianBlur(radius=radius))
    img.paste(region, (x1, y1))


def blackout_box(img: Image.Image, bbox: dict[str, float]) -> None:
    w, h = img.size
    left = float(bbox.get("Left", 0))
    top = float(bbox.get("Top", 0))
    width = float(bbox.get("Width", 0))
    height = float(bbox.get("Height", 0))

    pad = 4
    x1 = max(0, int(left * w) - pad)
    y1 = max(0, int(top * h) - pad)
    x2 = min(w, int((left + width) * w) + pad)
    y2 = min(h, int((top + height) * h) + pad)
    if x2 <= x1 or y2 <= y1:
        return

    draw = ImageDraw.Draw(img)
    draw.rectangle([x1, y1, x2, y2], fill=(0, 0, 0))


def extract_exif(img: Image.Image) -> dict[str, Any]:
    exif = img.getexif()
    had_exif = len(exif) > 0
    had_gps = 34853 in exif
    camera = f"{exif.get(271, '')} {exif.get(272, '')}".strip() or None
    timestamp = exif.get(306) or None
    return {
        "hadExif": had_exif,
        "hadGps": had_gps,
        "camera": camera,
        "timestamp": timestamp,
    }


def mark_failed(job_id: str | None, error: str) -> None:
    if not job_id:
        return
    try:
        table.update_item(
            Key={"jobId": job_id},
            UpdateExpression="SET #s = :s, #e = :e",
            ExpressionAttributeNames={"#s": "status", "#e": "error"},
            ExpressionAttributeValues={":s": "FAILED", ":e": error},
        )
    except Exception:  # noqa: BLE001
        logger.exception("Failed to write FAILED status for job %s", job_id)


def spans_overlap(a_start: int, a_end: int, b_start: int, b_end: int) -> bool:
    return a_start < b_end and b_start < a_end


def process_social(
    img: Image.Image,
    job_id: str,
    key: str,
    has_vip: bool,
    boxes: list[dict[str, Any]],
    audit: dict[str, Any],
) -> None:
    faces_blurred = 0
    vip_preserved = False

    if has_vip:
        try:
            resp = rekognition.compare_faces(
                SourceImage={
                    "S3Object": {"Bucket": RAW_BUCKET, "Name": f"vip/{job_id}.jpg"}
                },
                TargetImage={"S3Object": {"Bucket": RAW_BUCKET, "Name": key}},
                SimilarityThreshold=80,
            )
            vip_preserved = len(resp.get("FaceMatches", [])) > 0
            for face in resp.get("UnmatchedFaces", []):
                bbox = face.get("BoundingBox") or {}
                blur_box(img, bbox)
                faces_blurred += 1
                boxes.append(
                    {
                        "type": "FACE",
                        "left": float(bbox.get("Left", 0)),
                        "top": float(bbox.get("Top", 0)),
                        "width": float(bbox.get("Width", 0)),
                        "height": float(bbox.get("Height", 0)),
                    }
                )
        except ClientError as exc:
            logger.warning("CompareFaces failed, falling back to DetectFaces: %s", exc)
            faces_blurred, vip_preserved = _detect_and_blur_faces(img, key, boxes)
    else:
        faces_blurred, vip_preserved = _detect_and_blur_faces(img, key, boxes)

    plates_blurred = 0
    text_resp = rekognition.detect_text(
        Image={"S3Object": {"Bucket": RAW_BUCKET, "Name": key}}
    )
    for det in text_resp.get("TextDetections", []):
        if det.get("Type") not in ("LINE", "WORD"):
            continue
        if float(det.get("Confidence", 0)) < 75:
            continue
        text = det.get("DetectedText") or ""
        norm = re.sub(r"[^A-Z0-9]", "", text.upper())
        if not PLATE_RE.match(norm):
            continue
        bbox = (det.get("Geometry") or {}).get("BoundingBox") or {}
        blur_box(img, bbox)
        plates_blurred += 1
        boxes.append(
            {
                "type": "PLATE",
                "left": float(bbox.get("Left", 0)),
                "top": float(bbox.get("Top", 0)),
                "width": float(bbox.get("Width", 0)),
                "height": float(bbox.get("Height", 0)),
            }
        )

    audit["facesBlurred"] = faces_blurred
    audit["vipPreserved"] = vip_preserved
    audit["platesBlurred"] = plates_blurred


def _detect_and_blur_faces(
    img: Image.Image, key: str, boxes: list[dict[str, Any]]
) -> tuple[int, bool]:
    resp = rekognition.detect_faces(
        Image={"S3Object": {"Bucket": RAW_BUCKET, "Name": key}},
        Attributes=["DEFAULT"],
    )
    count = 0
    for face in resp.get("FaceDetails", []):
        bbox = face.get("BoundingBox") or {}
        blur_box(img, bbox)
        count += 1
        boxes.append(
            {
                "type": "FACE",
                "left": float(bbox.get("Left", 0)),
                "top": float(bbox.get("Top", 0)),
                "width": float(bbox.get("Width", 0)),
                "height": float(bbox.get("Height", 0)),
            }
        )
    return count, False


def _word_spans_from_textract(key: str) -> list[tuple[int, int, str, dict[str, float]]]:
    resp = textract.detect_document_text(
        Document={"S3Object": {"Bucket": RAW_BUCKET, "Name": key}}
    )
    word_spans: list[tuple[int, int, str, dict[str, float]]] = []
    parts: list[str] = []
    cursor = 0
    for block in resp.get("Blocks", []):
        if block.get("BlockType") != "WORD":
            continue
        word_text = block.get("Text") or ""
        if parts:
            parts.append(" ")
            cursor += 1
        start_idx = cursor
        parts.append(word_text)
        cursor += len(word_text)
        end_idx = cursor
        bbox = (block.get("Geometry") or {}).get("BoundingBox") or {}
        word_spans.append((start_idx, end_idx, word_text, bbox))
    return word_spans


def _word_spans_from_rekognition(key: str) -> list[tuple[int, int, str, dict[str, float]]]:
    """Fallback OCR when Textract is unavailable on the account."""
    resp = rekognition.detect_text(
        Image={"S3Object": {"Bucket": RAW_BUCKET, "Name": key}}
    )
    word_spans: list[tuple[int, int, str, dict[str, float]]] = []
    parts: list[str] = []
    cursor = 0
    for det in resp.get("TextDetections", []):
        if det.get("Type") != "WORD":
            continue
        if float(det.get("Confidence", 0)) < 50:
            continue
        word_text = det.get("DetectedText") or ""
        if parts:
            parts.append(" ")
            cursor += 1
        start_idx = cursor
        parts.append(word_text)
        cursor += len(word_text)
        end_idx = cursor
        bbox = (det.get("Geometry") or {}).get("BoundingBox") or {}
        word_spans.append((start_idx, end_idx, word_text, bbox))
    return word_spans


def _is_subscription_error(exc: ClientError) -> bool:
    code = (exc.response or {}).get("Error", {}).get("Code", "")
    return code in {
        "SubscriptionRequiredException",
        "AccessDeniedException",
        "UnrecognizedClientException",
    }


def process_pii(
    img: Image.Image,
    key: str,
    boxes: list[dict[str, Any]],
    audit: dict[str, Any],
) -> None:
    try:
        word_spans = _word_spans_from_textract(key)
    except ClientError as exc:
        if not _is_subscription_error(exc):
            raise
        logger.warning(
            "Textract unavailable (%s); falling back to Rekognition DetectText",
            exc,
        )
        word_spans = _word_spans_from_rekognition(key)

    # Normalize spans to contiguous offsets for Comprehend overlap matching
    rebuilt: list[str] = []
    cursor = 0
    normalized: list[tuple[int, int, str, dict[str, float]]] = []
    for _s, _e, word_text, bbox in word_spans:
        if rebuilt:
            rebuilt.append(" ")
            cursor += 1
        start_idx = cursor
        rebuilt.append(word_text)
        cursor += len(word_text)
        normalized.append((start_idx, cursor, word_text, bbox))
    word_spans = normalized
    full_text = "".join(rebuilt)

    pii_types: set[str] = set()
    redacted_indices: set[int] = set()

    if full_text:
        entity_ranges: list[tuple[int, int, str]] = []
        try:
            entities = comprehend.detect_pii_entities(
                Text=full_text[:90000], LanguageCode="en"
            )
            for ent in entities.get("Entities", []):
                if float(ent.get("Score", 0)) < 0.6:
                    continue
                etype = ent.get("Type") or "UNKNOWN"
                pii_types.add(etype)
                entity_ranges.append(
                    (
                        int(ent.get("BeginOffset", 0)),
                        int(ent.get("EndOffset", 0)),
                        etype,
                    )
                )
        except ClientError as exc:
            if not _is_subscription_error(exc):
                raise
            logger.warning(
                "Comprehend unavailable (%s); using regex PII fallback only",
                exc,
            )

        for i, (start_idx, end_idx, word_text, bbox) in enumerate(word_spans):
            for b_start, b_end, _etype in entity_ranges:
                if spans_overlap(start_idx, end_idx, b_start, b_end):
                    redacted_indices.add(i)
                    break

    for i, (_s, _e, word_text, bbox) in enumerate(word_spans):
        if i in redacted_indices:
            continue
        digits = re.sub(r"[^0-9]", "", word_text) or ""
        if (
            EMAIL_RE.search(word_text)
            or AWS_KEY_RE.search(word_text)
            or API_KEY_RE.search(word_text)
            or LONG_NUM_RE.match(digits)
            or ("@" in word_text)
        ):
            if EMAIL_RE.search(word_text) or "@" in word_text:
                pii_types.add("EMAIL")
            if AWS_KEY_RE.search(word_text) or API_KEY_RE.search(word_text):
                pii_types.add("AWS_ACCESS_KEY")
            if LONG_NUM_RE.match(digits):
                pii_types.add("PHONE")
            redacted_indices.add(i)

    for i in sorted(redacted_indices):
        _s, _e, _word, bbox = word_spans[i]
        blackout_box(img, bbox)
        boxes.append(
            {
                "type": "PII",
                "left": float(bbox.get("Left", 0)),
                "top": float(bbox.get("Top", 0)),
                "width": float(bbox.get("Width", 0)),
                "height": float(bbox.get("Height", 0)),
            }
        )

    audit["piiEntitiesRedacted"] = sorted(pii_types)
    audit["facesBlurred"] = 0
    audit["vipPreserved"] = False
    audit["platesBlurred"] = 0


def process_moderate(
    img: Image.Image,
    job_id: str,
    key: str,
    boxes: list[dict[str, Any]],
    audit: dict[str, Any],
    t0: float,
) -> bool:
    """Returns True if quarantined (caller should return early)."""
    resp = rekognition.detect_moderation_labels(
        Image={"S3Object": {"Bucket": RAW_BUCKET, "Name": key}},
        MinConfidence=75,
    )
    labels = resp.get("ModerationLabels") or []
    if labels:
        flags = [
            {
                "name": lab.get("Name"),
                "confidence": float(lab.get("Confidence", 0)),
            }
            for lab in labels
        ]
        try:
            s3.delete_object(Bucket=RAW_BUCKET, Key=key)
            raw_deleted = True
        except ClientError:
            logger.exception("Failed to delete raw object during quarantine")
            raw_deleted = False

        audit.update(
            {
                "moderationFlags": flags,
                "rawDeleted": raw_deleted,
                "latencyMs": int((time.time() - t0) * 1000),
                "facesBlurred": 0,
                "vipPreserved": False,
                "platesBlurred": 0,
                "piiEntitiesRedacted": [],
            }
        )
        table.update_item(
            Key={"jobId": job_id},
            UpdateExpression="SET #s = :s, audit = :a",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":s": "QUARANTINED", ":a": to_dynamo(audit)},
        )
        return True

    faces_blurred, _ = _detect_and_blur_faces(img, key, boxes)
    audit["facesBlurred"] = faces_blurred
    audit["vipPreserved"] = False
    audit["platesBlurred"] = 0
    audit["moderationFlags"] = []
    return False


def process_record(record: dict[str, Any]) -> None:
    t0 = time.time()
    job_id: str | None = None

    body = json.loads(record["body"])
    records = body.get("Records") or []
    if not records:
        logger.info("Ignoring non-S3 / empty SQS body")
        return

    s3_info = records[0].get("s3") or {}
    bucket = (s3_info.get("bucket") or {}).get("name") or RAW_BUCKET
    key = urllib.parse.unquote_plus((s3_info.get("object") or {}).get("key") or "")

    if not key or not key.startswith("jobs/"):
        logger.info("Ignoring key outside jobs/ prefix: %s", key)
        return

    job_id = key.split("/")[-1].rsplit(".", 1)[0]
    logger.info("Processing jobId=%s key=%s bucket=%s", job_id, key, bucket)

    job_resp = table.get_item(Key={"jobId": job_id})
    job = job_resp.get("Item") or {}
    preset = job.get("preset", "social")
    has_vip = bool(job.get("hasVip", False))

    table.update_item(
        Key={"jobId": job_id},
        UpdateExpression="SET #s = :s",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={":s": "PROCESSING"},
    )

    obj = s3.get_object(Bucket=bucket, Key=key)
    raw_bytes = obj["Body"].read()

    img = Image.open(io.BytesIO(raw_bytes))
    exif_stripped = extract_exif(img)
    img = ImageOps.exif_transpose(img).convert("RGB")

    boxes: list[dict[str, Any]] = []
    audit: dict[str, Any] = {
        "facesBlurred": 0,
        "vipPreserved": False,
        "platesBlurred": 0,
        "piiEntitiesRedacted": [],
        "exifStripped": exif_stripped,
        "moderationFlags": [],
        "rawDeleted": False,
        "sha256": None,
        "latencyMs": 0,
    }

    if preset == "social":
        process_social(img, job_id, key, has_vip, boxes, audit)
    elif preset == "pii":
        process_pii(img, key, boxes, audit)
    elif preset == "moderate":
        quarantined = process_moderate(img, job_id, key, boxes, audit, t0)
        if quarantined:
            return
    else:
        raise ValueError(f"Unknown preset: {preset}")

    out_buf = io.BytesIO()
    # Omit exif= so all metadata is stripped
    img.save(out_buf, format="JPEG", quality=90)
    out_bytes = out_buf.getvalue()
    sha256 = hashlib.sha256(out_bytes).hexdigest()

    s3.put_object(
        Bucket=CLEAN_BUCKET,
        Key=f"clean/{job_id}.jpg",
        Body=out_bytes,
        ContentType="image/jpeg",
    )

    raw_deleted = True
    try:
        s3.delete_object(Bucket=RAW_BUCKET, Key=key)
        if has_vip:
            s3.delete_object(Bucket=RAW_BUCKET, Key=f"vip/{job_id}.jpg")
    except ClientError:
        logger.exception("Failed to delete raw object(s)")
        raw_deleted = False

    audit["sha256"] = sha256
    audit["rawDeleted"] = raw_deleted
    audit["latencyMs"] = int((time.time() - t0) * 1000)

    table.update_item(
        Key={"jobId": job_id},
        UpdateExpression="SET #s = :s, audit = :a, boxes = :b",
        ExpressionAttributeNames={"#s": "status"},
        ExpressionAttributeValues={
            ":s": "DONE",
            ":a": to_dynamo(audit),
            ":b": to_dynamo(boxes),
        },
    )
    logger.info(
        "Job %s DONE in %sms sha256=%s",
        job_id,
        audit["latencyMs"],
        sha256[:16],
    )


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    for record in event.get("Records", []):
        job_id: str | None = None
        try:
            # Best-effort extract jobId for failure path before full parse
            try:
                body = json.loads(record.get("body") or "{}")
                key = urllib.parse.unquote_plus(
                    (((body.get("Records") or [{}])[0].get("s3") or {})
                     .get("object") or {})
                    .get("key")
                    or ""
                )
                if key.startswith("jobs/"):
                    job_id = key.split("/")[-1].rsplit(".", 1)[0]
            except Exception:  # noqa: BLE001
                pass

            process_record(record)
        except Exception as exc:  # noqa: BLE001
            logger.error("Unhandled worker error: %s\n%s", exc, traceback.format_exc())
            mark_failed(job_id, str(exc))
            # Do not re-raise — avoid infinite PENDING/PROCESSING; DLQ still
            # receives messages that fail after maxReceiveCount if we re-raise.
            # Prefer FAILED status for UI; re-raise only if job_id unknown.
            if not job_id:
                raise
    return {"ok": True}
