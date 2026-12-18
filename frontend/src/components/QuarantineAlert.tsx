import { Ban, Trash2 } from "lucide-react";
import type { Audit } from "../api";

export default function QuarantineAlert({ audit }: { audit: Audit | null }) {
  const flags = audit?.moderationFlags ?? [];
  return (
    <section
      role="alert"
      className="rounded-xl border border-red-500/60 bg-red-500/10 p-5"
      aria-labelledby="quarantine-title"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-300">
          <Ban className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="quarantine-title" className="text-lg font-semibold text-red-200">
            Blocked from Public Delivery
          </h2>
          <p className="mt-0.5 text-sm text-red-200/80">
            ZeroLeak quarantined this image. It was never written to the public bucket or CloudFront.
          </p>

          {flags.length > 0 && (
            <ul className="mt-4 space-y-1.5">
              {flags.map((f) => (
                <li
                  key={f.name}
                  className="flex items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-slate-950/60 px-3 py-2"
                >
                  <span className="truncate text-sm font-medium text-red-100">{f.name}</span>
                  <span className="shrink-0 font-mono text-sm tabular text-red-300">{f.confidence.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-4 inline-flex items-center gap-1.5 text-sm text-slate-300">
            <Trash2 className="size-4 text-red-300" aria-hidden />
            Raw upload purged: <span className="font-semibold">{audit?.rawDeleted ? "Yes" : "Pending"}</span>
          </p>
        </div>
      </div>
    </section>
  );
}
