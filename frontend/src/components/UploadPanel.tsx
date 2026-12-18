import { useCallback, useRef, useState, type DragEvent } from "react";
import { ImagePlus, Loader2, ScanFace, ShieldHalf, X } from "lucide-react";
import { TOOLS, type ToolDefinition } from "../tools";

interface UploadPanelProps {
  selectedToolId: string;
  onSelectTool: (id: string) => void;
  mainFile: File | null;
  onMainFile: (file: File | null) => void;
  vipFile: File | null;
  onVipFile: (file: File | null) => void;
  busy: boolean;
  onSubmit: () => void;
}

const ACCEPT = "image/jpeg,image/png,image/webp";

export default function UploadPanel({
  selectedToolId,
  onSelectTool,
  mainFile,
  onMainFile,
  vipFile,
  onVipFile,
  busy,
  onSubmit,
}: UploadPanelProps) {
  const selected = TOOLS.find((t) => t.id === selectedToolId) ?? TOOLS[0];

  return (
    <section className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {TOOLS.map((tool) => (
          <ToolCard
            key={tool.id}
            tool={tool}
            active={tool.id === selected.id}
            disabled={busy}
            onClick={() => onSelectTool(tool.id)}
          />
        ))}
      </div>

      <div className={`grid gap-3 ${selected.requiresVip ? "sm:grid-cols-[2fr_1fr]" : "grid-cols-1"}`}>
        <DropZone
          label="Drop an image to sanitize"
          hint="JPG, PNG or WebP"
          icon={<ImagePlus className="size-6" aria-hidden />}
          file={mainFile}
          onFile={onMainFile}
          disabled={busy}
          tall
        />
        {selected.requiresVip && (
          <DropZone
            label="VIP selfie (optional)"
            hint="This face stays unblurred"
            icon={<ScanFace className="size-6" aria-hidden />}
            file={vipFile}
            onFile={onVipFile}
            disabled={busy}
          />
        )}
      </div>

      <button
        type="button"
        onClick={onSubmit}
        disabled={!mainFile || busy}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
      >
        {busy ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Sanitizing…
          </>
        ) : (
          <>
            <ShieldHalf className="size-4" aria-hidden />
            Sanitize with {selected.title}
          </>
        )}
      </button>
    </section>
  );
}

function ToolCard({
  tool,
  active,
  disabled,
  onClick,
}: {
  tool: ToolDefinition;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = tool.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`group flex flex-col gap-2 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60 ${
        active
          ? "border-emerald-500/60 bg-emerald-500/10"
          : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`flex size-8 items-center justify-center rounded-lg ${
            active ? "bg-emerald-500/20 text-emerald-300" : "bg-slate-800 text-slate-300"
          }`}
        >
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-400">
          {tool.badge}
        </span>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-slate-100">{tool.title}</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-pretty text-slate-400">{tool.subtitle}</p>
      </div>
      <p className="mt-auto text-[10px] text-slate-500">{tool.services.join(" · ")}</p>
    </button>
  );
}

function DropZone({
  label,
  hint,
  icon,
  file,
  onFile,
  disabled,
  tall = false,
}: {
  label: string;
  hint: string;
  icon: React.ReactNode;
  file: File | null;
  onFile: (file: File | null) => void;
  disabled: boolean;
  tall?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const accept = useCallback(
    (f: File | undefined) => {
      if (f && f.type.startsWith("image/")) onFile(f);
    },
    [onFile],
  );

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (!disabled) accept(e.dataTransfer.files[0]);
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={file ? `${label}: ${file.name}` : label}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`relative flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
        tall ? "min-h-32" : "min-h-32"
      } ${
        dragging
          ? "border-emerald-400 bg-emerald-500/10"
          : file
            ? "border-emerald-600/50 bg-slate-900/60"
            : "border-slate-700 bg-slate-900/40 hover:border-slate-600"
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          accept(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <span className={file ? "text-emerald-400" : "text-slate-500"}>{icon}</span>
      {file ? (
        <>
          <p className="max-w-full truncate text-sm font-medium text-slate-100">{file.name}</p>
          <p className="text-xs text-slate-400 tabular">{(file.size / 1024).toFixed(0)} KB · {file.type || "image"}</p>
          {!disabled && (
            <button
              type="button"
              aria-label={`Remove ${file.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onFile(null);
              }}
              className="absolute right-2 top-2 rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm font-medium text-slate-200">{label}</p>
          <p className="text-xs text-slate-500">{hint} · click or drag</p>
        </>
      )}
    </div>
  );
}
