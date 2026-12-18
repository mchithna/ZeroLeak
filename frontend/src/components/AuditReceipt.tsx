import { useState } from "react";
import { Check, CircleCheck, Copy } from "lucide-react";
import type { Audit } from "../api";
import { SectionLabel } from "./UploadPanel";

export default function AuditReceipt({ audit }: { audit: Audit }) {
  const exif = audit.exifStripped;
  const removed = [exif?.hadGps ? "GPS" : null, exif?.camera ? "camera" : null, exif?.timestamp && !exif?.camera ? "timestamp" : null].filter(
    Boolean,
  ) as string[];

  return (
    <section className="border-t border-zinc-800/80 pt-3.5">
      <SectionLabel>Privacy audit</SectionLabel>
      <dl>
        <Row label="Faces blurred">
          <Mono>{audit.facesBlurred}</Mono>
        </Row>
        <Row label="Plates / text">
          <Mono>{audit.platesBlurred}</Mono>
        </Row>
        <Row label="VIP preserved">
          {audit.vipPreserved ? <span className="text-emerald-400">Yes</span> : <span className="text-zinc-500">None</span>}
        </Row>
        {audit.piiEntitiesRedacted.length > 0 && (
          <Row label="PII redacted" top>
            <span className="flex flex-wrap justify-end gap-1">
              {audit.piiEntitiesRedacted.map((p) => (
                <span key={p} className="rounded border border-zinc-700/80 bg-zinc-900 px-1.5 py-px font-mono text-[10px] text-zinc-300">
                  {p}
                </span>
              ))}
            </span>
          </Row>
        )}
        <Row label="EXIF / GPS">
          {exif?.hadExif ? (
            <span className="inline-flex items-center gap-1.5 text-zinc-200">
              <CircleCheck className="size-3.5 text-emerald-400" aria-hidden />
              {removed.length > 0 ? `Stripped (${removed.join(", ")} removed)` : "Stripped"}
            </span>
          ) : (
            <span className="text-zinc-500">None detected</span>
          )}
        </Row>
        <Row label="Raw source">
          {audit.rawDeleted ? <span className="text-zinc-200">Purged from S3</span> : <span className="text-red-400">Not purged</span>}
        </Row>
        <Row label="Latency">
          <Mono>{audit.latencyMs.toLocaleString()} ms</Mono>
        </Row>
        <Row label="SHA-256" last>
          {audit.sha256 ? <HashCopy hash={audit.sha256} /> : <span className="text-zinc-600">—</span>}
        </Row>
      </dl>
    </section>
  );
}

function Row({ label, children, top = false, last = false }: { label: string; children: React.ReactNode; top?: boolean; last?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-3 py-1.5 text-xs ${top ? "items-start" : "items-center"} ${
        last ? "" : "border-b border-zinc-800/60"
      }`}
    >
      <dt className="shrink-0 text-zinc-500">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-zinc-100 tabular">{children}</span>;
}

function HashCopy({ hash }: { hash: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={hash}
      aria-label="Copy SHA-256 hash"
      onClick={async () => {
        await navigator.clipboard.writeText(hash);
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
      className="inline-flex items-center gap-1.5 rounded px-1 font-mono text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-zinc-400"
    >
      {hash.slice(0, 8)}…
      {copied ? <Check className="size-3 text-emerald-400" aria-hidden /> : <Copy className="size-3 text-zinc-500" aria-hidden />}
    </button>
  );
}
