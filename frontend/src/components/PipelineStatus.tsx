import { Check, Cloud, Cpu, Inbox, Lock, ShieldAlert, X } from "lucide-react";
import type { JobStatus } from "../api";

export type Phase = "idle" | "uploading" | "queued" | "processing" | "done" | "quarantined" | "failed";

interface PipelineStatusProps {
  phase: Phase;
  status?: JobStatus;
}

type StepState = "pending" | "active" | "complete" | "error" | "blocked";

export default function PipelineStatus({ phase }: PipelineStatusProps) {
  const states = stepStates(phase);
  const quarantined = phase === "quarantined";

  const steps = [
    { label: "Private S3 Vault", icon: Lock },
    { label: "SQS Queue", icon: Inbox },
    { label: "AWS AI Inspection", icon: Cpu },
    { label: quarantined ? "Quarantined" : "CloudFront", icon: quarantined ? ShieldAlert : Cloud },
  ];

  return (
    <ol className="flex items-start" aria-label="Sanitization pipeline">
      {steps.map((step, i) => {
        const state = states[i];
        const Icon = step.icon;
        return (
          <li key={step.label} className="flex flex-1 items-start last:flex-none">
            <div className="flex w-20 flex-col items-center gap-1.5 sm:w-24">
              <span
                className={`flex size-9 items-center justify-center rounded-full border transition-colors ${circleClass(state)}`}
                aria-hidden
              >
                {state === "complete" ? (
                  <Check className="size-4" />
                ) : state === "error" ? (
                  <X className="size-4" />
                ) : (
                  <Icon className={`size-4 ${state === "active" ? "animate-pulse" : ""}`} />
                )}
              </span>
              <span className={`text-center text-[11px] font-medium leading-tight ${labelClass(state)}`}>
                {i + 1}. {step.label}
              </span>
              <span className="sr-only">{state}</span>
            </div>
            {i < steps.length - 1 && (
              <div className="mt-4 h-px flex-1 bg-slate-800">
                <div
                  className={`h-px transition-all duration-500 ${
                    states[i] === "complete" ? "w-full bg-emerald-500" : "w-0"
                  }`}
                />
              </div>
            )}
          </li>
        );
      })}
    </ol>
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
      return ["complete", "complete", "complete", "blocked"];
    case "failed":
      return ["complete", "complete", "error", "pending"];
  }
}

function circleClass(state: StepState): string {
  switch (state) {
    case "complete":
      return "border-emerald-500 bg-emerald-500/15 text-emerald-300";
    case "active":
      return "border-sky-400 bg-sky-500/15 text-sky-300";
    case "error":
    case "blocked":
      return "border-red-500 bg-red-500/15 text-red-300";
    default:
      return "border-slate-700 bg-slate-900 text-slate-500";
  }
}

function labelClass(state: StepState): string {
  switch (state) {
    case "complete":
      return "text-emerald-300";
    case "active":
      return "text-sky-300";
    case "error":
    case "blocked":
      return "text-red-300";
    default:
      return "text-slate-500";
  }
}
