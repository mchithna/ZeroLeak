import { ShieldX, Trash2 } from "lucide-react";
import type { Audit } from "../api";

export default function QuarantineAlert({ audit }: { audit: Audit | null }) {
  const flags = audit?.moderationFlags ?? [];

  return (
    <section
      role="alert"
      aria-labelledby="quarantine-title"
      className="w-full max-w-lg overflow-hidden rounded-xl border border-red-500/30 bg-[#140B0C]"
    >
      <div className="flex items-start gap-3 border-b border-red-500/20 px-5 py-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-red-500/40 text-red-400">
          <ShieldX className="size-4.5" strokeWidth={1.75} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-wider text-red-400">Quarantined</p>
          <h2 id="quarantine-title" className="mt-0.5 text-base font-semibold text-zinc-50">
            Blocked from Public Delivery
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-pretty text-zinc-400">
            Moderation flagged this image. It was never written to the clean bucket or served by CloudFront.
          </p>
        </div>
      </div>

      <div className="px-5 py-4">
        <h3 className="mb-3 text-[11px] font-medium uppercase tracking-wider text-zinc-500">Flagged labels</h3>
        {flags.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {flags.map((f) => (
              <li key={f.name}>
                <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                  <span className="truncate text-zinc-200">{f.name}</span>
                  <span className="shrink-0 font-mono text-red-300 tabular">{f.confidence.toFixed(1)}%</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-zinc-800">
                  <div className="h-full rounded-full bg-red-400" style={{ width: `${Math.min(100, f.confidence)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-zinc-500">No label details returned.</p>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-red-500/20 px-5 py-3 text-xs text-zinc-400">
        <Trash2 className="size-3.5 text-red-400" aria-hidden />
        {audit?.rawDeleted ? "Raw upload permanently purged from S3" : "Raw upload purge pending"}
      </div>
    </section>
  );
}
