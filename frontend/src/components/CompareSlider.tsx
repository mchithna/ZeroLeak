import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Download, FileJson, Loader2, MoveHorizontal } from "lucide-react";
import { downloadAuditReceipt, downloadCleanImage, type BoxType, type JobResponse } from "../api";

interface CompareSliderProps {
  originalUrl: string;
  job: JobResponse;
}

const BOX_STYLES: Record<BoxType, string> = {
  FACE: "border-sky-400 bg-sky-400/20",
  PLATE: "border-amber-400 bg-amber-400/20",
  PII: "border-fuchsia-400 bg-fuchsia-400/20",
};

export default function CompareSlider({ originalUrl, job }: CompareSliderProps) {
  const [position, setPosition] = useState(50);
  const [showBoxes, setShowBoxes] = useState(false);
  const [cleanSrc, setCleanSrc] = useState(job.cleanUrl ?? job.fallbackUrl ?? "");
  const [downloading, setDownloading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  useEffect(() => {
    setCleanSrc(job.cleanUrl ?? job.fallbackUrl ?? "");
  }, [job.cleanUrl, job.fallbackUrl]);

  const updateFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.min(100, Math.max(0, pct)));
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) updateFromClientX(e.clientX);
  };

  const stopDrag = () => {
    dragging.current = false;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") setPosition((p) => Math.max(0, p - 5));
    if (e.key === "ArrowRight") setPosition((p) => Math.min(100, p + 5));
  };

  const handleCleanError = () => {
    if (job.fallbackUrl && cleanSrc !== job.fallbackUrl) setCleanSrc(job.fallbackUrl);
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadCleanImage(job);
    } finally {
      setDownloading(false);
    }
  };

  const boxes = job.boxes ?? [];

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Before and after comparison"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        onKeyDown={onKeyDown}
        className="relative w-full cursor-ew-resize touch-none select-none overflow-hidden rounded-xl border border-slate-800 bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
      >
        <img
          src={cleanSrc}
          onError={handleCleanError}
          alt="Sanitized output"
          className="block max-h-[52vh] w-full object-contain"
          draggable={false}
        />

        <div
          className="absolute inset-0"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          aria-hidden
        >
          <img src={originalUrl} alt="" className="block max-h-[52vh] w-full object-contain" draggable={false} />
        </div>

        {showBoxes && (
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            {boxes.map((b, i) => (
              <div
                key={i}
                className={`absolute rounded-sm border-2 ${BOX_STYLES[b.type]}`}
                style={{
                  left: `${b.left * 100}%`,
                  top: `${b.top * 100}%`,
                  width: `${b.width * 100}%`,
                  height: `${b.height * 100}%`,
                }}
              >
                <span className="absolute -top-4 left-0 rounded bg-slate-950/80 px-1 text-[9px] font-semibold text-slate-100">
                  {b.type}
                </span>
              </div>
            ))}
          </div>
        )}

        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/80 shadow-[0_0_8px_rgba(0,0,0,0.6)]"
          style={{ left: `${position}%` }}
          aria-hidden
        >
          <span className="absolute left-1/2 top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg">
            <MoveHorizontal className="size-4" />
          </span>
        </div>

        <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-slate-950/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-200">
          Before
        </span>
        <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-emerald-500/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-950">
          Sanitized
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-300">
          <input
            type="checkbox"
            role="switch"
            checked={showBoxes}
            onChange={(e) => setShowBoxes(e.target.checked)}
            className="peer sr-only"
          />
          <span className="relative h-5 w-9 rounded-full bg-slate-700 transition-colors peer-checked:bg-emerald-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald-400 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
          Show detection boxes
          <span className="text-xs text-slate-500 tabular">({boxes.length})</span>
        </label>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-500 px-3.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:opacity-60"
          >
            {downloading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
            Download clean image
          </button>
          <button
            type="button"
            onClick={() => downloadAuditReceipt(job)}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-700 px-3.5 text-sm font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            <FileJson className="size-4" aria-hidden />
            Audit receipt
          </button>
        </div>
      </div>
    </div>
  );
}
