import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Layers, ScanLine, ShieldCheck, type LucideIcon } from "lucide-react";
import {
  createJob,
  pollJob,
  resolveContentType,
  uploadToS3,
  type JobResponse,
} from "./api";
import { DEFAULT_TOOL_ID, getTool } from "./tools";
import UploadPanel from "./components/UploadPanel";
import PipelineStatus, { type Phase } from "./components/PipelineStatus";
import CompareSlider from "./components/CompareSlider";
import AuditReceipt from "./components/AuditReceipt";
import QuarantineAlert from "./components/QuarantineAlert";
import ArchitectureTab from "./components/ArchitectureTab";

type Tab = "studio" | "architecture";

const SERVICES = ["S3", "SQS", "Lambda", "Rekognition", "Textract", "Comprehend", "CloudFront"];

export default function App() {
  const [tab, setTab] = useState<Tab>("studio");
  const [toolId, setToolId] = useState(DEFAULT_TOOL_ID);
  const [mainFile, setMainFile] = useState<File | null>(null);
  const [vipFile, setVipFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [job, setJob] = useState<JobResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelPoll = useRef<(() => void) | null>(null);

  const tool = getTool(toolId);
  const busy = phase === "uploading" || phase === "queued" || phase === "processing";

  useEffect(() => {
    if (!mainFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(mainFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [mainFile]);

  useEffect(() => () => cancelPoll.current?.(), []);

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-50">ZeroLeak</h1>
              <p className="text-xs text-slate-400">Zero-Trust Media Sanitization Hub</p>
            </div>
          </div>
          <div className="hidden items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/70 px-3 py-1 text-[11px] text-slate-400 md:flex">
            <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
            <span className="font-medium text-slate-200">ap-south-1</span>
            {SERVICES.map((s) => (
              <span key={s}>
                <span className="text-slate-600"> • </span>
                {s}
              </span>
            ))}
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 px-4" aria-label="Main">
          <TabButton active={tab === "studio"} onClick={() => setTab("studio")} icon={ScanLine}>
            Sanitize Studio
          </TabButton>
          <TabButton active={tab === "architecture"} onClick={() => setTab("architecture")} icon={Layers}>
            Architecture &amp; API
          </TabButton>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5">
        {tab === "architecture" ? (
          <ArchitectureTab />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="flex flex-col gap-4">
              <UploadPanel
                selectedToolId={toolId}
                onSelectTool={handleSelectTool}
                mainFile={mainFile}
                onMainFile={handleMainFile}
                vipFile={vipFile}
                onVipFile={setVipFile}
                busy={busy}
                onSubmit={handleSubmit}
              />
              {phase === "done" && job?.audit && <AuditReceipt audit={job.audit} />}
            </div>

            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-4">
                <PipelineStatus phase={phase} status={job?.status} />
              </div>

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-200">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="break-words">{error}</span>
                </div>
              )}

              {phase === "quarantined" && <QuarantineAlert audit={job?.audit ?? null} />}

              {phase === "done" && job && previewUrl && <CompareSlider originalUrl={previewUrl} job={job} />}

              {phase !== "done" && phase !== "quarantined" && (
                <div className="flex min-h-64 flex-1 items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-900/40">
                  {previewUrl ? (
                    <img src={previewUrl} alt="Original upload preview" className={`max-h-[52vh] w-full object-contain ${busy ? "opacity-60" : ""}`} />
                  ) : (
                    <p className="px-6 text-center text-sm text-slate-500">
                      Pick a tool, drop an image, and ZeroLeak will show the before/after here.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function TabButton({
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
      className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
        active ? "border-emerald-400 text-slate-50" : "border-transparent text-slate-400 hover:text-slate-200"
      }`}
    >
      <Icon className="size-4" aria-hidden />
      {children}
    </button>
  );
}
