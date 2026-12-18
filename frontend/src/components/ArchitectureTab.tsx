import { useState } from "react";
import {
  ArrowRight,
  Brain,
  Check,
  Cloud,
  Copy,
  Database,
  HardDrive,
  Inbox,
  Lock,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { API_ENDPOINT } from "../api";

interface NodeDef {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tone: "slate" | "sky" | "violet" | "emerald";
}

const PIPELINE: NodeDef[][] = [
  [{ title: "S3 Raw", subtitle: "Private · presigned PUT · 1-day expiry", icon: Lock, tone: "slate" }],
  [{ title: "SQS + DLQ", subtitle: "jobs/ prefix only · 2 retries", icon: Inbox, tone: "sky" }],
  [{ title: "Lambda Worker", subtitle: "python3.12 · Pillow · 1024 MB", icon: Zap, tone: "sky" }],
  [
    { title: "Rekognition", subtitle: "Faces · Text · Moderation", icon: Brain, tone: "violet" },
    { title: "Textract", subtitle: "Document OCR", icon: Brain, tone: "violet" },
    { title: "Comprehend", subtitle: "PII entities", icon: Brain, tone: "violet" },
  ],
  [
    { title: "S3 Clean", subtitle: "EXIF stripped JPEG", icon: HardDrive, tone: "emerald" },
    { title: "CloudFront OAC", subtitle: "HTTPS delivery", icon: Cloud, tone: "emerald" },
    { title: "DynamoDB Audit", subtitle: "Job status + receipt", icon: Database, tone: "emerald" },
  ],
];

const TONES: Record<NodeDef["tone"], string> = {
  slate: "border-slate-700 bg-slate-900 text-slate-300",
  sky: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  violet: "border-violet-500/40 bg-violet-500/10 text-violet-300",
  emerald: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
};

export default function ArchitectureTab() {
  const endpoint = API_ENDPOINT || "https://<api-id>.execute-api.ap-south-1.amazonaws.com";
  const curl = `# 1. Create a ZeroLeak job
curl -s -X POST ${endpoint}/jobs \\
  -H "Content-Type: application/json" \\
  -d '{"preset":"pii","hasVip":false,"contentType":"image/jpeg"}'

# 2. Upload the image to the returned uploadUrl
curl -s -X PUT "<uploadUrl>" \\
  -H "Content-Type: image/jpeg" \\
  --data-binary @screenshot.jpg

# 3. Poll until DONE / QUARANTINED / FAILED
curl -s ${endpoint}/jobs/<jobId>`;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="arch-title">
        <h2 id="arch-title" className="text-base font-semibold text-slate-100">
          Serverless pipeline
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Every upload lands in a private vault, is inspected by AWS AI services, and only clean output reaches the CDN.
        </p>

        <div className="mt-4 flex flex-col items-stretch gap-2 lg:flex-row lg:items-center">
          {PIPELINE.map((column, ci) => (
            <div key={ci} className="flex flex-col items-center gap-2 lg:flex-row lg:flex-1">
              <div className="flex w-full flex-col gap-2">
                {column.map((node) => (
                  <ArchNode key={node.title} node={node} />
                ))}
              </div>
              {ci < PIPELINE.length - 1 && (
                <ArrowRight className="size-4 shrink-0 rotate-90 text-slate-600 lg:rotate-0" aria-hidden />
              )}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="curl-title">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <h2 id="curl-title" className="text-base font-semibold text-slate-100">
              ZeroLeak Privacy-as-a-Service API
            </h2>
            <p className="text-sm text-slate-400">Copy, paste, and sanitize from any client.</p>
          </div>
          <CopyButton text={curl} />
        </div>
        <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/80 p-4 font-mono text-xs leading-relaxed text-slate-300">
          {curl}
        </pre>
      </section>
    </div>
  );
}

function ArchNode({ node }: { node: NodeDef }) {
  const Icon = node.icon;
  return (
    <div className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 ${TONES[node.tone]}`}>
      <Icon className="size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-100">{node.title}</p>
        <p className="truncate text-[10px] text-slate-400">{node.subtitle}</p>
      </div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
    >
      {copied ? <Check className="size-3.5 text-emerald-400" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
