import {
  Camera,
  Car,
  Clock,
  Fingerprint,
  MapPinOff,
  ScanFace,
  ShieldCheck,
  Trash2,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import type { Audit } from "../api";

interface AuditReceiptProps {
  audit: Audit;
}

export default function AuditReceipt({ audit }: AuditReceiptProps) {
  const exif = audit.exifStripped;
  const metaParts = [
    exif?.hadGps ? "GPS location" : null,
    exif?.camera ? `Camera: ${exif.camera}` : null,
    exif?.timestamp ? `Taken: ${exif.timestamp}` : null,
  ].filter(Boolean) as string[];

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4" aria-labelledby="audit-title">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="audit-title" className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <ShieldCheck className="size-4 text-emerald-400" aria-hidden />
          Leaks Prevented
        </h2>
        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
          Sanitized
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2">
        <Stat icon={ScanFace} label="Faces blurred" value={audit.facesBlurred} />
        <Stat icon={Car} label="Plates blurred" value={audit.platesBlurred} />
        <Stat icon={Clock} label="Latency" value={`${audit.latencyMs.toLocaleString()} ms`} />
        <Stat icon={Trash2} label="Raw file auto-deleted" value={audit.rawDeleted ? "Yes" : "No"} ok={audit.rawDeleted} />
      </dl>

      {audit.vipPreserved && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
          <UserCheck className="size-3.5" aria-hidden />
          VIP face preserved
        </p>
      )}

      <div className="mt-3">
        <h3 className="mb-1.5 text-xs font-medium text-slate-400">PII entities redacted</h3>
        {audit.piiEntitiesRedacted.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {audit.piiEntitiesRedacted.map((p) => (
              <li
                key={p}
                className="rounded-md border border-fuchsia-500/40 bg-fuchsia-500/10 px-2 py-0.5 font-mono text-[11px] text-fuchsia-200"
              >
                {p}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">None detected</p>
        )}
      </div>

      <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
        <h3 className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-300">
          {exif?.hadGps ? (
            <MapPinOff className="size-3.5 text-amber-400" aria-hidden />
          ) : (
            <Camera className="size-3.5 text-slate-400" aria-hidden />
          )}
          EXIF metadata stripped
        </h3>
        {exif?.hadExif ? (
          <ul className="space-y-0.5 text-xs text-slate-400">
            {metaParts.length > 0 ? (
              metaParts.map((m) => (
                <li key={m} className="truncate">
                  <span className="text-slate-500 line-through decoration-red-400/70">{m}</span>
                </li>
              ))
            ) : (
              <li>Metadata removed</li>
            )}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">No EXIF found in the original</p>
        )}
      </div>

      {audit.sha256 && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500" title={audit.sha256}>
          <Fingerprint className="size-3.5" aria-hidden />
          SHA-256 <span className="font-mono text-slate-300">{audit.sha256.slice(0, 16)}…</span>
        </p>
      )}
    </section>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  ok,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  ok?: boolean;
}) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
      <dt className="flex items-center gap-1.5 text-[11px] text-slate-400">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </dt>
      <dd className={`mt-0.5 text-lg font-semibold tabular ${ok === false ? "text-red-300" : ok ? "text-emerald-300" : "text-slate-100"}`}>
        {value}
      </dd>
    </div>
  );
}
