import { Check, X } from "lucide-react";

export type Phase = "idle" | "uploading" | "queued" | "processing" | "done" | "quarantined" | "failed";

type StepState = "pending" | "active" | "complete" | "error";

export default function PipelineStatus({ phase }: { phase: Phase }) {
  const states = stepStates(phase);
  const labels = ["Vault", "Queue", "AI Inspect", phase === "quarantined" ? "Quarantined" : "Clean"];

  return (
    <ol className="flex min-w-0 items-center gap-2" aria-label="Sanitization pipeline">
      {labels.map((label, i) => (
        <li key={label} className="flex items-center gap-2">
          <span className="flex items-center gap-1.5">
            <Indicator state={states[i]} />
            <span className={`whitespace-nowrap text-xs ${textClass(states[i])}`}>{label}</span>
            <span className="sr-only">({states[i]})</span>
          </span>
          {i < labels.length - 1 && (
            <span className={`hidden h-px w-5 sm:block ${states[i] === "complete" ? "bg-zinc-500" : "bg-zinc-800"}`} aria-hidden />
          )}
        </li>
      ))}
    </ol>
  );
}

function Indicator({ state }: { state: StepState }) {
  if (state === "complete") {
    return (
      <span className="flex size-4 items-center justify-center rounded-full border border-zinc-500 text-zinc-200" aria-hidden>
        <Check className="size-2.5" strokeWidth={3} />
      </span>
    );
  }
  if (state === "error") {
    return (
      <span className="flex size-4 items-center justify-center rounded-full border border-red-400/70 text-red-400" aria-hidden>
        <X className="size-2.5" strokeWidth={3} />
      </span>
    );
  }
  if (state === "active") {
    return (
      <span className="flex size-4 items-center justify-center" aria-hidden>
        <span className="size-2 animate-pulse rounded-full bg-sky-400" />
      </span>
    );
  }
  return (
    <span className="flex size-4 items-center justify-center" aria-hidden>
      <span className="size-1.5 rounded-full bg-zinc-700" />
    </span>
  );
}

function stepStates(phase: Phase): StepState[] {
  switch (phase) {
    case "idle":
      return ["pending", "pending", "pending", "pending"];
    case "uploading":
      return ["active", "pending", "pending", "pending"];
    case "queued":
      return ["complete", "active", "pending", "pending"];
    case "processing":
      return ["complete", "complete", "active", "pending"];
    case "done":
      return ["complete", "complete", "complete", "complete"];
    case "quarantined":
      return ["complete", "complete", "complete", "error"];
    case "failed":
      return ["complete", "complete", "error", "pending"];
  }
}

function textClass(state: StepState): string {
  if (state === "complete") return "text-zinc-200";
  if (state === "active") return "text-sky-300";
  if (state === "error") return "text-red-400";
  return "text-zinc-600";
}
