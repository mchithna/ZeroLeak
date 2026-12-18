import { ImagePlus, Loader2, Lock, Plus, X } from "lucide-react";
import { TOOLS } from "../tools";
import { formatBytes, formatLabel, useObjectUrl } from "../useObjectUrl";
import DropTarget from "./DropTarget";

interface UploadPanelProps {
  selectedToolId: string;
  onSelectTool: (id: string) => void;
  mainFile: File | null;
  mainPreview: string | null;
  onMainFile: (file: File | null) => void;
  vipFile: File | null;
  onVipFile: (file: File | null) => void;
  busy: boolean;
  busyLabel: string;
  onSubmit: () => void;
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-2.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">{children}</h2>;
}

export default function UploadPanel({
  selectedToolId,
  onSelectTool,
  mainFile,
  mainPreview,
  onMainFile,
  vipFile,
  onVipFile,
  busy,
  busyLabel,
  onSubmit,
}: UploadPanelProps) {
  const selected = TOOLS.find((t) => t.id === selectedToolId) ?? TOOLS[0];
  const vipPreview = useObjectUrl(vipFile);

  return (
    <>
      <section>
        <SectionLabel>Sanitization mode</SectionLabel>
        <div role="radiogroup" aria-label="Sanitization mode" className="flex flex-col gap-1.5">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = tool.id === selected.id;
            return (
              <button
                key={tool.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={busy}
                onClick={() => onSelectTool(tool.id)}
                className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 disabled:cursor-not-allowed ${
                  active
                    ? "border-zinc-700 border-l-2 border-l-zinc-100 bg-zinc-800/60"
                    : "border-zinc-800/80 bg-zinc-900/80 hover:border-zinc-700 hover:bg-zinc-900"
                } ${busy && !active ? "opacity-50" : ""}`}
              >
                <span
                  className={`flex size-8 shrink-0 items-center justify-center rounded-md border ${
                    active ? "border-zinc-600 bg-zinc-800 text-zinc-100" : "border-zinc-800 bg-zinc-950/60 text-zinc-400"
                  }`}
                >
                  <Icon className="size-4" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className={`block text-[13px] font-medium ${active ? "text-zinc-50" : "text-zinc-200"}`}>
                    {tool.title}
                  </span>
                  <span className="block truncate text-[11px] text-zinc-500">{tool.subtitle}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <SectionLabel>Input media</SectionLabel>
        <div className="flex flex-col gap-1.5">
          {mainFile ? (
            <FileRow
              title={mainFile.name}
              meta={`${formatBytes(mainFile.size)} · ${formatLabel(mainFile)}`}
              preview={mainPreview}
              onClear={busy ? undefined : () => onMainFile(null)}
            />
          ) : (
            <DropTarget onFile={onMainFile} disabled={busy} label="Choose an image to sanitize">
              {(dragging) => (
                <div
                  className={`flex items-center gap-3 rounded-lg border border-dashed px-3 py-3 transition-colors ${
                    dragging ? "border-zinc-400 bg-zinc-800/60" : "border-zinc-700/80 bg-zinc-900/50 hover:border-zinc-600"
                  }`}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-zinc-950/60 text-zinc-400">
                    <ImagePlus className="size-4" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] text-zinc-200">Click or drop image</span>
                    <span className="block font-mono text-[11px] text-zinc-500">JPG, PNG, WebP</span>
                  </span>
                </div>
              )}
            </DropTarget>
          )}

          {selected.requiresVip &&
            (vipFile ? (
              <FileRow
                title="VIP Selfie"
                meta={`${formatBytes(vipFile.size)} · whitelisted face`}
                preview={vipPreview}
                round
                onClear={busy ? undefined : () => onVipFile(null)}
              />
            ) : (
              <DropTarget onFile={onVipFile} disabled={busy} label="Add a VIP reference selfie (optional)">
                {(dragging) => (
                  <div
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                      dragging ? "border-zinc-500 bg-zinc-800/60" : "border-zinc-800/80 bg-zinc-900/80 hover:border-zinc-700"
                    }`}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-zinc-700 text-zinc-500">
                      <Plus className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] text-zinc-200">VIP Selfie (Optional)</span>
                      <span className="block truncate text-[11px] text-zinc-500">+ Add reference selfie to whitelist your face</span>
                    </span>
                  </div>
                )}
              </DropTarget>
            ))}

          <button
            type="button"
            onClick={onSubmit}
            disabled={!mainFile || busy}
            className="mt-1.5 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-zinc-100 px-4 text-[13px] font-medium text-zinc-950 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {busyLabel}
              </>
            ) : (
              <>
                <Lock className="size-3.5" strokeWidth={2} aria-hidden />
                Sanitize Image
              </>
            )}
          </button>
        </div>
      </section>
    </>
  );
}

function FileRow({
  title,
  meta,
  preview,
  round = false,
  onClear,
}: {
  title: string;
  meta: string;
  preview: string | null;
  round?: boolean;
  onClear?: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-zinc-800/80 bg-zinc-900/80 px-3 py-2.5">
      <span
        className={`size-9 shrink-0 overflow-hidden border border-zinc-700 bg-zinc-950 ${round ? "rounded-full" : "rounded-md"}`}
      >
        {preview && <img src={preview} alt="" className="size-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-zinc-100">{title}</span>
        <span className="block font-mono text-[11px] text-zinc-500 tabular">{meta}</span>
      </span>
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label={`Remove ${title}`}
          className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-zinc-400"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
