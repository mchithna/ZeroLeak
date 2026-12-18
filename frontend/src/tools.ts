import type { LucideIcon } from "lucide-react";
import { FileText, ShieldCheck, Users } from "lucide-react";
import type { Preset } from "./api";

export interface ToolDefinition {
  id: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  preset: Preset;
  requiresVip: boolean;
  badge: string;
  services: string[];
}

// Reorder, rename, or regroup tools here; UI renders this list as-is.
export const TOOLS: ToolDefinition[] = [
  {
    id: "social-share",
    title: "Social Share",
    subtitle: "Blur bystander faces and license plates. Optionally keep one VIP face.",
    icon: Users,
    preset: "social",
    requiresVip: true,
    badge: "Faces + Plates",
    services: ["Rekognition DetectFaces", "CompareFaces", "DetectText"],
  },
  {
    id: "screenshot-pii",
    title: "Screenshot / Doc PII",
    subtitle: "Black out emails, phone numbers, card numbers, and API keys.",
    icon: FileText,
    preset: "pii",
    requiresVip: false,
    badge: "Text Redaction",
    services: ["Textract", "Comprehend PII", "Regex Guard"],
  },
  {
    id: "safe-publish",
    title: "Safe Publish",
    subtitle: "Quarantine unsafe content; blur faces on everything that passes.",
    icon: ShieldCheck,
    preset: "moderate",
    requiresVip: false,
    badge: "Moderation Gate",
    services: ["Rekognition Moderation", "DetectFaces"],
  },
];

export const DEFAULT_TOOL_ID = TOOLS[0].id;

export function getTool(id: string): ToolDefinition {
  return TOOLS.find((t) => t.id === id) ?? TOOLS[0];
}
