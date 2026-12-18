# ZeroLeak

**Zero-Trust Media Sanitization Hub on AWS**

ZeroLeak is a serverless, event-driven media sanitization platform that automatically strips visual, textual, and metadata privacy leaks from images before they are published. Raw uploads never touch public storage—every file is inspected in an isolated AWS pipeline, scrubbed or quarantined, delivered via CloudFront, and permanently purged from the raw ingestion bucket.

**Target Region:** `ap-south-1` (Mumbai)

## The Problem

Everyday photos and screenshots routinely expose sensitive data:

* **Visual leaks:** Unblurred bystanders and vehicle license plates in street or group photos.
* **Textual PII:** Customer names, emails, phone numbers, payment card numbers, and leaked API keys (`AKIA...`) in chat, receipt, or terminal screenshots.
* **Hidden metadata:** Smartphone GPS coordinates, camera models, and timestamps embedded in EXIF headers.
* **Moderation risks:** User-generated uploads landing directly in public buckets without automated safety screening.

Manual redaction is slow, error-prone, and rarely strips hidden file metadata. ZeroLeak places an automated, zero-trust sanitization gate in front of public delivery.

## Core Sanitization Pipelines

| Mode | Preset | What It Does |
| :--- | :--- | :--- |
| **Social Share** | `social` | Detects and blurs bystander faces and vehicle license plates. Supports an optional **VIP Face Whitelist** selfie (`CompareFaces`) to keep the main subject sharp while blurring everyone else. |
| **Screenshot / Doc PII** | `pii` | Extracts text and permanently blacks out sensitive PII—including names, emails, phone numbers, credit/debit numbers, and AWS access keys—using Amazon Textract + Comprehend (with Rekognition + Regex fallback). |
| **Safe Publish** | `moderate` | Screens uploads for unsafe/NSFW content via Amazon Rekognition Moderation. Flagged images are **quarantined** (blocked from public delivery) with confidence scores; safe images have faces blurred and are published cleanly. |

### Every Job Includes

* **EXIF / GPS Metadata Scrubbing:** Strips camera info, timestamps, and GPS coordinates via Pillow inside Lambda.
* **Raw Source Auto-Deletion:** Permanently purges the original upload from the private raw S3 bucket immediately after processing (backed by a 1-day S3 lifecycle safety net).
* **Interactive Before / After Studio:** Draggable comparison slider with toggleable detection bounding boxes (`FACE`, `PLATE`, `PII`).
* **Verifiable Privacy Receipt:** Downloadable JSON audit trail containing redacted entity counts, latency (`ms`), raw-deletion confirmation, and a **SHA-256** integrity hash of the sanitized output.

## Architecture

ZeroLeak uses a decoupled, 100% serverless AWS architecture with zero idle compute cost. Images upload directly to a private S3 vault via short-lived presigned URLs, bypassing API Gateway payload limits.

```mermaid
flowchart LR
    User["React Studio / API Client"] -->|1. POST /jobs| APIGW["Amazon API Gateway\n(HTTP API)"]
    APIGW --> APIFn["Lambda\napi_handler"]
    APIFn --> DDB[("Amazon DynamoDB\nJob & Audit Store")]
    User -->|2. Presigned PUT| RawS3[("Amazon S3\nPrivate Raw Vault")]
    RawS3 -->|S3 Event| SQS["Amazon SQS\n+ Dead-Letter Queue"]
    SQS --> Worker["Lambda\nsanitizer_worker"]
    Worker --> AI["Amazon Rekognition\nAmazon Textract\nAmazon Comprehend"]
    Worker -->|Sanitized Image| CleanS3[("Amazon S3\nPrivate Clean Bucket")]
    Worker -->|Purge Raw File| RawS3
    Worker -->|Write Audit & SHA-256| DDB
    CleanS3 -->|OAC| CF["Amazon CloudFront"]
    CF -->|3. Clean Delivery| User
```

### AWS Services Used

* **Amazon S3:** Private raw ingestion bucket (presigned PUT + 1-day lifecycle rule) and private clean output bucket.
* **Amazon SQS:** Decoupled job queue with a Dead-Letter Queue (DLQ) for fault tolerance.
* **AWS Lambda (Python 3.12):** Serverless API handler (`api_handler`) and event-driven image processor (`sanitizer_worker`).
* **Amazon API Gateway (HTTP API):** Lightweight endpoints for job creation and status polling.
* **Amazon Rekognition:** Face detection, VIP face comparison (`CompareFaces`), scene text/plate detection, and content moderation.
* **Amazon Textract:** OCR word extraction and bounding-box mapping for documents and screenshots.
* **Amazon Comprehend:** NLP-based PII entity detection (names, emails, phone numbers, card numbers).
* **Amazon DynamoDB:** On-demand job state and privacy audit persistence.
* **Amazon CloudFront:** Secure global delivery via Origin Access Control (OAC).
* **AWS Amplify:** Frontend static hosting and SPA routing.
* **AWS SAM, CloudFormation, IAM & CloudWatch:** Infrastructure as Code, least-privilege IAM roles, and observability.

## Screenshots

### Social Share (VIP Whitelist)

Six bystander faces blurred while the whitelisted VIP stays sharp. Drag the slider to compare original and sanitized output.

![Social Share with VIP whitelist](docs/screenshots/social-vip.png)

### Screenshot / Doc PII Redaction

Name, email, phone, card number and AWS access key permanently blacked out, with EXIF stripped and the raw upload purged.

![PII redaction on a receipt](docs/screenshots/pii-redaction.png)

### Safe Publish (Quarantine Gate)

Rekognition Moderation flags unsafe content (here, Weapons and Violence at 99.9%); the image is never written to the clean bucket or served by CloudFront.

![Quarantined upload](docs/screenshots/quarantine.png)

## Privacy-as-a-Service API

ZeroLeak can be integrated directly into any external upload workflow with two HTTP calls ( `<API_ENDPOINT>` ):

### 1. Create a Sanitization Job

```bash
curl -X POST https://<API_ENDPOINT>/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "preset": "social",
    "hasVip": false,
    "contentType": "image/jpeg"
  }'
```

Upload the image binary via HTTP `PUT` to the returned `uploadUrl` using the exact same `Content-Type` header. *(If `hasVip: true`, upload the VIP selfie to `vipUploadUrl` first before uploading the main image.)*

### 2. Poll Job Status & Audit Receipt

```bash
curl https://<API_ENDPOINT>/jobs/<jobId>
```

Returns `status` (`PENDING | PROCESSING | DONE | QUARANTINED | FAILED`), `cleanUrl`, `fallbackUrl`, normalized `boxes`, and the full `audit` object.

## Tech Stack

* **Backend:** Python 3.12, AWS SAM, Boto3, Pillow
* **Frontend:** React, TypeScript, Vite, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons

## Local Development & Deployment

### Prerequisites

* AWS CLI configured with credentials for `ap-south-1`
* AWS SAM CLI
* Node.js 20+ and npm

### 1. Deploy Backend (`backend/`)

```bash
cd backend
sam validate --lint
sam build
sam deploy --guided
```

Note the `ApiEndpoint` and `CloudFrontDomain` stack outputs after deployment.

### 2. Run Frontend (`frontend/`)

```bash
cd frontend
cp .env.example .env
# Populate VITE_API_ENDPOINT and VITE_CLOUDFRONT_DOMAIN in .env

npm install
npm run dev
```

### 3. Production Build

```bash
cd frontend
npm run build
```

Deploy the contents of `frontend/dist/` to AWS Amplify, Vercel, or S3 + CloudFront.

## Security & Cleanup

* All S3 buckets block public access by default; clean outputs are served strictly through CloudFront OAC or short-lived presigned URLs.
* To tear down all AWS backend resources cleanly after testing:

```bash
cd backend
sam delete --stack-name zeroleak-stack --region ap-south-1
```