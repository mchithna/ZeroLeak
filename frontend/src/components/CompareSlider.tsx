import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { JobResponse } from "../api";

interface CompareSliderProps {
  originalUrl: string;
  job: JobResponse;
  showBoxes: boolean;
}

const CORNER_BADGE =
  "pointer-events-none absolute top-2.5 rounded border border-zinc-700/70 bg-zinc-950/80 px-2 py-0.5 font-mono text-[10px] tracking-wider text-zinc-200";

export default function CompareSlider({ originalUrl, job, showBoxes }: CompareSliderProps) {
  const [position, setPosition] = useState(50);
  const [cleanSrc, setCleanSrc] = useState(job.cleanUrl ?? job.fallbackUrl ?? "");
  const frameRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  useEffect(() => {
    setCleanSrc(job.cleanUrl ?? job.fallbackUrl ?? "");
  }, [job.cleanUrl, job.fallbackUrl]);

  const updateFromClientX = useCallback((clientX: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") setPosition((p) => Math.max(0, p - 5));
    if (e.key === "ArrowRight") setPosition((p) => Math.min(100, p + 5));
  };

  const handleCleanError = () => {
    if (job.fallbackUrl && cleanSrc !== job.fallbackUrl) setCleanSrc(job.fallbackUrl);
  };

  const boxes = job.boxes ?? [];

  return (
    // Inline-block frame shrinks to the rendered image so percentage boxes align with image pixels
    <div className="inline-block max-w-full overflow-hidden rounded-xl border border-zinc-800 bg-black">
      <div
        ref={frameRef}
        role="slider"
        tabIndex={0}
        aria-label="Before and after comparison"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={(e) => dragging.current && updateFromClientX(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        className="relative block cursor-ew-resize touch-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-zinc-300"
      >
        <img
          src={cleanSrc}
          onError={handleCleanError}
          alt="Sanitized output"
          draggable={false}
          className="block h-auto max-h-[calc(100vh-190px)] w-auto max-w-full"
        />

        <img
          src={originalUrl}
          alt=""
          aria-hidden
          draggable={false}
          className="absolute inset-0 size-full"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        />

        {showBoxes && (
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            {boxes.map((b, i) => (
              <div
                key={i}
                className="absolute border-[1.5px] border-sky-400"
                style={{
                  left: `${b.left * 100}%`,
                  top: `${b.top * 100}%`,
                  width: `${b.width * 100}%`,
                  height: `${b.height * 100}%`,
                }}
              >
                <span className="absolute -top-[19px] -left-[1.5px] whitespace-nowrap bg-zinc-950/90 px-1.5 py-0.5 font-mono text-[10px] leading-none text-zinc-100">
                  {b.type}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="pointer-events-none absolute inset-y-0 w-px bg-white" style={{ left: `${position}%` }} aria-hidden>
          <span className="absolute left-1/2 top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-zinc-900 shadow-[0_2px_10px_rgb(0_0_0/0.5)]">
            <ChevronLeft className="-mr-1 size-3.5" strokeWidth={2.5} />
            <ChevronRight className="-ml-1 size-3.5" strokeWidth={2.5} />
          </span>
        </div>

        <span className={`${CORNER_BADGE} left-2.5`}>ORIGINAL</span>
        <span className={`${CORNER_BADGE} right-2.5`}>SANITIZED</span>
      </div>
    </div>
  );
}
