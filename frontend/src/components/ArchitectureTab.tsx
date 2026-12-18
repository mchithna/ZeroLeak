import { useState } from "react";
import {
  Brain,
  Check,
  ChevronRight,
  Cloud,
  Copy,
  Database,
  HardDrive,
  Inbox,
  Lock,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { API_ENDPOINT, CLOUDFRONT_DOMAIN } from "../api";

interface FlowNode {
  title: string;
  detail: string;
  icon: LucideIcon;
}

const FLOW: FlowNode[][] = [
  [{ title: "S3 Raw", detail: "Private · presigned PUT", icon: Lock }],
  [{ title: "SQS + DLQ", detail: "jobs/ prefix · 2 retries", icon: Inbox }],
  [{ title: "Lambda Worker", detail: "python3.12 · 1024 MB", icon: Zap }],
  [
    { title: "Rekognition", detail: "Faces · text · moderation", icon: Brain },
    { title: "Textract", detail: "Document OCR", icon: Brain },
    { title: "Comprehend", detail: "PII entities", icon: Brain },
  ],
  [
    { title: "S3 Clean", detail: "EXIF-stripped JPEG", icon: HardDrive },
    { title: "CloudFront OAC", detail: "HTTPS delivery", icon: Cloud },
    { title: "DynamoDB", detail: "Job status & audit", icon: Database },
  ],
];

const SERVICES: { name: string; role: string }[] = [
  { name: "S3", role: "Private raw vault + clean output" },
  { name: "SQS", role: "Job queue with dead-letter queue" },
  { name: "Lambda", role: "API handler + sanitizer worker" },
  { name: "Rekognition", role: "Faces, plates, moderation" },
  { name: "Textract", role: "Screenshot & document OCR" },
  { name: "Comprehend", role: "PII entity detection" },
  { name: "CloudFront", role: "OAC-signed public delivery" },
  { name: "DynamoDB", role: "Job state, 24h TTL audit" },
];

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
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-6 py-8">
      <section aria-labelledby="flow-title">
        <Heading id="flow-title" title="Serverless pipeline" caption="Uploads stay private until AWS AI services clear them for delivery." />
        <div className="mt-4 flex flex-col items-stretch gap-2 rounded-xl border border-zinc-800/80 bg-[#111113] p-4 lg:flex-row lg:items-center">
          {FLOW.map((column, ci) => (
            <div key={ci} className="flex flex-col items-center gap-2 lg:flex-1 lg:flex-row">
              <div className="flex w-full flex-col gap-1.5">
                {column.map((node) => {
                  const Icon = node.icon;
                  return (
                    <div key={node.title} className="flex items-center gap-2.5 rounded-lg border border-zinc-800/80 bg-zinc-900/80 px-3 py-2">
                      <Icon className="size-4 shrink-0 text-zinc-400" strokeWidth={1.75} aria-hidden />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-100">{node.title}</p>
                        <p className="truncate font-mono text-[10px] text-zinc-500">{node.detail}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              {ci < FLOW.length - 1 && (
                <ChevronRight className="size-4 shrink-0 rotate-90 text-zinc-600 lg:rotate-0" aria-hidden />
              )}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="services-title">
        <Heading
          id="services-title"
          title="Live in ap-south-1"
          caption={CLOUDFRONT_DOMAIN ? `CDN: ${CLOUDFRONT_DOMAIN}` : "Asia Pacific (Mumbai)"}
        />
        <dl className="mt-4 grid grid-cols-2 overflow-hidden rounded-xl border border-zinc-800/80 bg-[#111113] md:grid-cols-4">
          {SERVICES.map((s) => (
            <div key={s.name} className="border-b border-r border-zinc-800/60 px-4 py-3">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-zinc-100">
                <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
                {s.name}
              </dt>
              <dd className="mt-0.5 text-[11px] text-zinc-500">{s.role}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="curl-title">
        <Heading id="curl-title" title="ZeroLeak Privacy-as-a-Service API" caption="Sanitize from any client in three calls." />
        <div className="mt-4 overflow-hidden rounded-xl border border-zinc-800/80 bg-[#0D0D0F]">
          <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-2">
            <span className="flex items-center gap-1.5" aria-hidden>
              <span className="size-2.5 rounded-full bg-zinc-700" />
              <span className="size-2.5 rounded-full bg-zinc-700" />
              <span className="size-2.5 rounded-full bg-zinc-700" />
              <span className="ml-2 font-mono text-[11px] text-zinc-500">bash</span>
            </span>
            <CopyButton text={curl} />
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-zinc-300">{curl}</pre>
        </div>
      </section>
    </div>
  );
}

function Heading({ id, title, caption }: { id: string; title: string; caption: string }) {
  return (
    <div>
      <h2 id={id} className="text-sm font-semibold text-zinc-100">
        {title}
      </h2>
      <p className="mt-0.5 text-xs text-zinc-500">{caption}</p>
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
      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-zinc-400"
    >
      {copied ? <Check className="size-3.5 text-emerald-400" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
