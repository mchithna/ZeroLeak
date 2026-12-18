export const API_ENDPOINT = (import.meta.env.VITE_API_ENDPOINT as string | undefined)?.replace(/\/$/, "") ?? "";
export const CLOUDFRONT_DOMAIN = (import.meta.env.VITE_CLOUDFRONT_DOMAIN as string | undefined) ?? "";

export type Preset = "social" | "pii" | "moderate";
export type JobStatus = "PENDING" | "PROCESSING" | "DONE" | "QUARANTINED" | "FAILED";
export const TERMINAL_STATUSES: JobStatus[] = ["DONE", "QUARANTINED", "FAILED"];

export interface CreateJobRequest {
  preset: Preset;
  hasVip: boolean;
  contentType: string;
}

export interface CreateJobResponse {
  jobId: string;
  uploadUrl: string;
  vipUploadUrl: string | null;
}

export interface ExifStripped {
  hadExif: boolean;
  hadGps: boolean;
  camera: string | null;
  timestamp: string | null;
}

export interface ModerationFlag {
  name: string;
  confidence: number;
}

export interface Audit {
  facesBlurred: number;
  vipPreserved: boolean;
  platesBlurred: number;
  piiEntitiesRedacted: string[];
  exifStripped: ExifStripped;
  moderationFlags: ModerationFlag[];
  rawDeleted: boolean;
  sha256: string | null;
  latencyMs: number;
}

export type BoxType = "FACE" | "PLATE" | "PII";

export interface DetectionBox {
  type: BoxType;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface JobResponse {
  jobId: string;
  status: JobStatus;
  preset: Preset;
  cleanUrl: string | null;
  fallbackUrl: string | null;
  error: string | null;
  audit: Audit | null;
  boxes: DetectionBox[] | null;
}

const SUPPORTED_UPLOAD_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function resolveContentType(file: File): string {
  const type = file.type.toLowerCase();
  if (type === "image/jpg") return "image/jpeg";
  if (SUPPORTED_UPLOAD_TYPES.has(type)) return type;
  return "image/jpeg";
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? `${res.status} ${res.statusText}`;
  } catch {
    return `${res.status} ${res.statusText}`;
  }
}

export async function createJob(req: CreateJobRequest): Promise<CreateJobResponse> {
  const res = await fetch(`${API_ENDPOINT}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(`Create job failed: ${await readError(res)}`);
  return (await res.json()) as CreateJobResponse;
}

export async function uploadToS3(url: string, file: File, contentType: string): Promise<void> {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!res.ok) throw new Error(`S3 upload failed: ${res.status} ${res.statusText}`);
}

export async function getJob(jobId: string): Promise<JobResponse> {
  const res = await fetch(`${API_ENDPOINT}/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) throw new Error(`Get job failed: ${await readError(res)}`);
  return (await res.json()) as JobResponse;
}

export function pollJob(
  jobId: string,
  onUpdate: (job: JobResponse) => void,
  intervalMs = 1000,
  timeoutMs = 120_000,
): { promise: Promise<JobResponse>; cancel: () => void } {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const started = Date.now();

  const promise = new Promise<JobResponse>((resolve, reject) => {
    const tick = async () => {
      if (cancelled) return;
      try {
        const job = await getJob(jobId);
        if (cancelled) return;
        onUpdate(job);
        if (TERMINAL_STATUSES.includes(job.status)) {
          resolve(job);
          return;
        }
      } catch (err) {
        if (cancelled) return;
        reject(err);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error("Timed out waiting for the sanitizer worker"));
        return;
      }
      timer = setTimeout(tick, intervalMs);
    };
    void tick();
  });

  return {
    promise,
    cancel: () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    },
  };
}

export async function downloadCleanImage(job: JobResponse): Promise<void> {
  const filename = `zeroleak-clean-${job.jobId}.jpg`;
  if (job.fallbackUrl) {
    try {
      const res = await fetch(job.fallbackUrl);
      if (!res.ok) throw new Error(String(res.status));
      saveBlob(await res.blob(), filename);
      return;
    } catch {
      // fall through to opening the CDN URL
    }
  }
  if (job.cleanUrl) window.open(job.cleanUrl, "_blank", "noopener");
}

export function downloadAuditReceipt(job: JobResponse): void {
  const receipt = {
    service: "ZeroLeak",
    jobId: job.jobId,
    status: job.status,
    preset: job.preset,
    cleanUrl: job.cleanUrl,
    audit: job.audit,
    boxes: job.boxes,
    generatedAt: new Date().toISOString(),
  };
  saveBlob(
    new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }),
    `zeroleak-audit-${job.jobId}.json`,
  );
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
