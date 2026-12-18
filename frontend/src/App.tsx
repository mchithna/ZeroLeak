import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileJson,
  ImagePlus,
  Layers,
  Loader2,
  RotateCcw,
  ScanLine,
  Shield,
  type LucideIcon,
} from "lucide-react";
import {
  createJob,
  downloadAuditReceipt,
  downloadCleanImage,
  pollJob,
  resolveContentType,
  uploadToS3,
  type JobResponse,
} from "./api";
import { DEFAULT_TOOL_ID, getTool } from "./tools";
import { imageFromClipboard, loadSample, useAvailableSamples, type SampleDefinition } from "./samples";
import { useObjectUrl } from "./useObjectUrl";
import UploadPanel from "./components/UploadPanel";
import PipelineStatus, { type Phase } from "./components/PipelineStatus";
import CompareSlider from "./components/CompareSlider";
import AuditReceipt from "./components/AuditReceipt";
import QuarantineAlert from "./components/QuarantineAlert";
import ArchitectureTab from "./components/ArchitectureTab";
import DropTarget from "./components/DropTarget";

type Tab = "studio" | "architecture";

const STAGE_TEXT: Partial<Record<Phase, string>> = {
  uploading: "Uploading to Private S3 Vault…",
  queued: "Queued in SQS…",
  processing: "Running AWS AI Inspection…",
};

const BUTTON_TEXT: Partial<Record<Phase, string>> = {
  uploading: "Uploading…",
  queued: "Queued…",
  processing: "Inspecting…",
};

export default function App() {
  const [tab, setTab] = useState<Tab>("studio");
  const [toolId, setToolId] = useState(DEFAULT_TOOL_ID);
  const [mainFile, setMainFile] = useState<File | null>(null);
  const [vipFile, setVipFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [job, setJob] = useState<JobResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);
  const cancelPoll = useRef<(() => void) | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const previewUrl = useObjectUrl(mainFile);
  const tool = getTool(toolId);
  const busy = phase === "uploading" || phase === "queued" || phase === "processing";
  const samples = useAvailableSamples();

  useEffect(
    () => () => {
      cancelPoll.current?.();
      window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const showToast = (message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  };

  useEffect(() => {
    if (tab !== "studio" || busy) return;
    const onPaste = (e: ClipboardEvent) => {
      const file = imageFromClipboard(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      setMainFile(file);
      resetResult();
      showToast("Image pasted from clipboard");
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [tab, busy]);

  const resetResult = () => {
    cancelPoll.current?.();
    setJob(null);
    setError(null);
    setPhase("idle");
  };

  const handleSelectTool = (id: string) => {
    setToolId(id);
    if (!getTool(id).requiresVip) setVipFile(null);
    resetResult();
  };

  const handleMainFile = (f: File | null) => {
    setMainFile(f);
    resetResult();
  };

  const handleSample = async (sample: SampleDefinition, withVip: boolean) => {
    setLoadingSample(sample.id);
    try {
      const loaded = await loadSample(sample, withVip);
      handleSelectTool(sample.toolId);
      setMainFile(loaded.file);
      if (loaded.vipFile) setVipFile(loaded.vipFile);
      showToast(`Loaded sample · ${sample.label}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not load sample");
    } finally {
      setLoadingSample(null);
    }
  };

  const handleSubmit = async () => {
    if (!mainFile) return;
    resetResult();
    setPhase("uploading");

    const contentType = resolveContentType(mainFile);
    const hasVip = tool.requiresVip && vipFile !== null;

    try {
      const created = await createJob({ preset: tool.preset, hasVip, contentType });

      if (hasVip && vipFile && created.vipUploadUrl) {
        await uploadToS3(created.vipUploadUrl, vipFile, contentType);
      }
      await uploadToS3(created.uploadUrl, mainFile, contentType);

      setPhase("queued");
      const poller = pollJob(created.jobId, (update) => {
        setJob(update);
        if (update.status === "PROCESSING") setPhase("processing");
      });
      cancelPoll.current = poller.cancel;

      const final = await poller.promise;
      setJob(final);
      setPhase(final.status === "DONE" ? "done" : final.status === "QUARANTINED" ? "quarantined" : "failed");
      if (final.status === "FAILED") setError(final.error ?? "The sanitizer worker failed.");
    } catch (err) {
      setPhase("failed");
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDownload = async () => {
    if (!job) return;
    setDownloading(true);
    try {
      await downloadCleanImage(job);
    } finally {
      setDownloading(false);
    }
  };

  const doneJob = phase === "done" ? job : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#09090B] text-zinc-200">
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-zinc-800/80 bg-[#111113] px-5">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex items-center gap-2.5">
            <Shield className="size-5 text-zinc-100" strokeWidth={1.75} aria-hidden />
            <div className="leading-tight">
              <h1 className="text-sm font-semibold tracking-tight text-zinc-50">ZeroLeak</h1>
              <p className="hidden text-[11px] text-zinc-500 sm:block">Zero-Trust Media Sanitization Hub</p>
            </div>
          </div>
          <span className="hidden h-6 w-px bg-zinc-800 md:block" aria-hidden />
          <nav aria-label="Main" className="flex rounded-lg border border-zinc-800 bg-zinc-900 p-1">
            <NavButton active={tab === "studio"} onClick={() => setTab("studio")} icon={ScanLine}>
              Sanitize Studio
            </NavButton>
            <NavButton active={tab === "architecture"} onClick={() => setTab("architecture")} icon={Layers}>
              Architecture &amp; API
            </NavButton>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-300 sm:inline-flex">
            <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
            ap-south-1
          </span>
          <span className="font-mono text-[11px] text-zinc-600">v1.2.0</span>
        </div>
      </header>

      {tab === "architecture" ? (
        <main className="bg-dot-grid flex-1">
          <ArchitectureTab />
        </main>
      ) : (
        <div className="grid flex-1 lg:h-[calc(100vh-56px)] lg:grid-cols-[340px_1fr]">
          <aside className="flex flex-col gap-3.5 overflow-y-auto border-zinc-800/80 bg-[#111113] p-4 lg:border-r">
            <UploadPanel
              selectedToolId={toolId}
              onSelectTool={handleSelectTool}
              mainFile={mainFile}
              mainPreview={previewUrl}
              onMainFile={handleMainFile}
              vipFile={vipFile}
              onVipFile={setVipFile}
              busy={busy}
              busyLabel={BUTTON_TEXT[phase] ?? "Working…"}
              onSubmit={handleSubmit}
            />
            {(phase === "done" || phase === "quarantined") && job?.audit && <AuditReceipt audit={job.audit} />}
          </aside>

          <main className="flex min-h-[60vh] min-w-0 flex-col bg-[#09090B]">
            <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-zinc-800/80 bg-[#0D0D0F] px-5 py-2">
              <PipelineStatus phase={phase} />
              {doneJob && (
                <div className="flex items-center gap-2">
                  <label className="mr-1 inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      role="switch"
                      checked={showBoxes}
                      onChange={(e) => setShowBoxes(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span className="relative h-4 w-7 shrink-0 rounded-full bg-zinc-700 transition-colors peer-checked:bg-zinc-100 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-zinc-400 after:absolute after:left-0.5 after:top-0.5 after:size-3 after:rounded-full after:bg-zinc-950 after:transition-transform peer-checked:after:translate-x-3" />
                    Show detection boxes
                    <span className="font-mono text-zinc-500 tabular">({doneJob.boxes?.length ?? 0})</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => downloadAuditReceipt(doneJob)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-400"
                  >
                    <FileJson className="size-3.5" aria-hidden />
                    JSON Receipt
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={downloading}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-xs font-medium text-zinc-950 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 disabled:opacity-60"
                  >
                    {downloading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
                    Download Clean Image
                  </button>
                </div>
              )}
            </div>

            <div className="bg-dot-grid relative flex flex-1 flex-col items-center justify-center gap-3 overflow-hidden px-6 pb-3 pt-6">
              {doneJob && previewUrl ? (
                <>
                  <CompareSlider originalUrl={previewUrl} job={doneJob} showBoxes={showBoxes} />
                  <p className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/90 px-3.5 py-1 font-mono text-[11px] text-zinc-400">
                    <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
                    SANITIZED &amp; SAFE
                    <span className="text-zinc-600">·</span>
                    {doneJob.audit?.sha256 ? "SHA-256 VERIFIED" : "VERIFIED"}
                  </p>
                </>
              ) : phase === "quarantined" ? (
                <QuarantineAlert audit={job?.audit ?? null} />
              ) : phase === "failed" ? (
                <FailedPanel message={error ?? "Something went wrong."} onRetry={handleSubmit} canRetry={!!mainFile} />
              ) : previewUrl ? (
                <div className="flex flex-col items-center gap-3">
                  <div
                    className={`relative inline-block max-w-full overflow-hidden rounded-xl border border-zinc-800 bg-black ${
                      busy ? "scan-overlay" : ""
                    }`}
                  >
                    <img
                      src={previewUrl}
                      alt="Original upload preview"
                      className={`block h-auto max-h-[calc(100vh-215px)] w-auto max-w-full ${busy ? "opacity-70" : ""}`}
                    />
                  </div>
                  <p className="inline-flex items-center gap-2 font-mono text-[11px] text-zinc-400" aria-live="polite">
                    {busy ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin text-sky-400" aria-hidden />
                        {STAGE_TEXT[phase]}
                      </>
                    ) : (
                      <>
                        <span className="size-1.5 rounded-full bg-zinc-500" aria-hidden />
                        Ready · choose a mode and press Sanitize Image
                      </>
                    )}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <DropTarget onFile={handleMainFile} label="Drop an image to inspect and sanitize" className="rounded-2xl">
                    {(dragging) => (
                      <div
                        className={`flex w-[min(35rem,85vw)] flex-col items-center gap-3 rounded-2xl border border-dashed px-8 pb-6 pt-12 text-center transition-colors ${
                          dragging ? "border-zinc-400 bg-zinc-900/80" : "border-zinc-800 bg-[#0D0D0F]/80 hover:border-zinc-700"
                        }`}
                      >
                        <span className="flex size-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300">
                          <ImagePlus className="size-5" strokeWidth={1.75} aria-hidden />
                        </span>
                        <p className="text-sm font-medium text-zinc-100">Drop an image to inspect &amp; sanitize</p>
                        <p className="font-mono text-[11px] text-zinc-500">Click, drop, or press Ctrl+V to paste · JPG, PNG, WebP</p>
                        <p className="mt-7 w-full border-t border-zinc-800/80 pt-4 font-mono text-[11px] text-zinc-500">
                          Raw source auto-purged from S3 · EXIF/GPS stripped · SHA-256 verified
                        </p>
                      </div>
                    )}
                  </DropTarget>
                  {samples.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <span className="font-mono text-[11px] text-zinc-500">Try sample:</span>
                      {samples.map(({ sample, hasVip }) => (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => handleSample(sample, hasVip)}
                          disabled={loadingSample !== null}
                          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/80 px-3 font-mono text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-zinc-400 disabled:opacity-60"
                        >
                          {loadingSample === sample.id && <Loader2 className="size-3 animate-spin" aria-hidden />}
                          {sample.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </main>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-[#111113]/95 px-3.5 py-2 text-xs text-zinc-200 shadow-lg shadow-black/40 backdrop-blur"
        >
          <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
          {toast}
        </div>
      )}
    </div>
  );
}

function NavButton({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-zinc-400 ${
        active ? "bg-zinc-800 text-zinc-50" : "text-zinc-400 hover:text-zinc-200"
      }`}
    >
      <Icon className="size-3.5" aria-hidden />
      <span className="hidden sm:inline">{children}</span>
    </button>
  );
}

function FailedPanel({ message, onRetry, canRetry }: { message: string; onRetry: () => void; canRetry: boolean }) {
  return (
    <section role="alert" className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#111113] p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-red-500/40 text-red-400">
          <AlertTriangle className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-zinc-50">Sanitization failed</h2>
          <p className="mt-1 break-words font-mono text-xs leading-relaxed text-zinc-400">{message}</p>
          {canRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-400"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Try Again
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
