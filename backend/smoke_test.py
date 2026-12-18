"""Live E2E smoke test against deployed ZeroLeak API."""

from __future__ import annotations

import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

# Override with ZEROLEAK_API_ENDPOINT env var after deploy, or pass as argv[1]
API = (
    os.environ.get("ZEROLEAK_API_ENDPOINT")
    or (sys.argv[1] if len(sys.argv) > 1 else None)
    or "https://o1mqo65be7.execute-api.ap-south-1.amazonaws.com"
)
IMG = Path(__file__).resolve().parents[1] / "test-assets" / "pii_sample.jpg"


def http_json(method: str, url: str, data=None, headers=None, timeout: int = 60):
    body = None
    hdrs = dict(headers or {})
    if data is not None and not isinstance(data, (bytes, bytearray)):
        body = json.dumps(data).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
    elif data is not None:
        body = data
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read(), resp.headers.get("Content-Type", "")


def main() -> int:
    print("=== POST /jobs ===")
    status, raw, _ = http_json(
        "POST",
        f"{API}/jobs",
        {"preset": "pii", "hasVip": False, "contentType": "image/jpeg"},
    )
    create = json.loads(raw)
    print(json.dumps(create, indent=2))
    if status != 200:
        print("SMOKE FAIL: create job", status)
        return 1

    job_id = create["jobId"]
    upload_url = create["uploadUrl"]

    print("=== PUT upload ===")
    req = urllib.request.Request(
        upload_url,
        data=IMG.read_bytes(),
        method="PUT",
        headers={"Content-Type": "image/jpeg"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        print("upload status", resp.status)

    print("=== Poll ===")
    final = None
    for i in range(40):
        time.sleep(1.5)
        _status, raw, _ = http_json("GET", f"{API}/jobs/{job_id}")
        job = json.loads(raw)
        print(f"poll {i + 1}: status={job.get('status')} error={job.get('error')}")
        if job.get("status") in ("DONE", "FAILED", "QUARANTINED"):
            final = job
            break

    print("=== FINAL ===")
    print(json.dumps(final, indent=2))
    if not final or final.get("status") != "DONE":
        print("SMOKE FAIL: job did not reach DONE")
        return 1

    audit = final.get("audit") or {}
    if audit.get("rawDeleted") is not True:
        print("SMOKE FAIL: rawDeleted", audit)
        return 1
    if not audit.get("piiEntitiesRedacted"):
        print("SMOKE FAIL: piiEntitiesRedacted empty", audit)
        return 1
    if not final.get("fallbackUrl") or not final.get("cleanUrl"):
        print("SMOKE FAIL: missing URLs", final)
        return 1

    print("=== GET fallbackUrl ===")
    req = urllib.request.Request(final["fallbackUrl"], method="GET")
    with urllib.request.urlopen(req, timeout=60) as resp:
        clean = resp.read()
        print(
            "fallback",
            resp.status,
            len(clean),
            resp.headers.get("Content-Type"),
        )
        if resp.status != 200 or clean[:2] != b"\xff\xd8":
            print("SMOKE FAIL: bad fallback image")
            return 1

    cimg = Image.open(io.BytesIO(clean))
    print("clean exif len", len(cimg.getexif()))
    print("SMOKE PASS")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except urllib.error.URLError as exc:
        print("NETWORK ERROR:", exc)
        raise SystemExit(2) from exc
