import { useEffect, useState } from "react";

export interface SampleDefinition {
  id: string;
  label: string;
  toolId: string;
  src: string;
  vipSrc?: string;
}

export interface LoadedSample {
  sample: SampleDefinition;
  file: File;
  vipFile: File | null;
}

export const SAMPLES: SampleDefinition[] = [
  { id: "receipt", label: "Confidential Receipt", toolId: "screenshot-pii", src: "/samples/confidential-receipt.png" },
  {
    id: "group",
    label: "Group Photo + VIP",
    toolId: "social-share",
    src: "/samples/group-photo.jpg",
    vipSrc: "/samples/vip-selfie.jpg",
  },
  { id: "moderation", label: "Moderation Check", toolId: "safe-publish", src: "/samples/moderation-check.jpg" },
];

const MIME_BY_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

// The Vite dev server answers unknown paths with index.html (200), so require an image content type.
async function imageExists(src: string): Promise<boolean> {
  try {
    const res = await fetch(src, { method: "HEAD", cache: "no-store" });
    return res.ok && (res.headers.get("content-type") ?? "").startsWith("image/");
  } catch {
    return false;
  }
}

async function fetchAsFile(src: string): Promise<File> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Sample not found: ${src}`);
  const blob = await res.blob();
  const name = src.split("/").pop() ?? "sample";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type = blob.type.startsWith("image/") ? blob.type : MIME_BY_EXT[ext] ?? "image/jpeg";
  return new File([blob], name, { type });
}

export function useAvailableSamples() {
  const [available, setAvailable] = useState<{ sample: SampleDefinition; hasVip: boolean }[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      SAMPLES.map(async (sample) => {
        const [main, vip] = await Promise.all([
          imageExists(sample.src),
          sample.vipSrc ? imageExists(sample.vipSrc) : Promise.resolve(false),
        ]);
        return main ? { sample, hasVip: vip } : null;
      }),
    ).then((results) => {
      if (!cancelled) setAvailable(results.filter((r): r is { sample: SampleDefinition; hasVip: boolean } => r !== null));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return available;
}

export async function loadSample(sample: SampleDefinition, withVip: boolean): Promise<LoadedSample> {
  const [file, vipFile] = await Promise.all([
    fetchAsFile(sample.src),
    withVip && sample.vipSrc ? fetchAsFile(sample.vipSrc) : Promise.resolve(null),
  ]);
  return { sample, file, vipFile };
}

const EXT_BY_MIME: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp" };

export function imageFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const item of Array.from(data.items)) {
    const ext = EXT_BY_MIME[item.type];
    if (item.kind === "file" && ext) {
      const blob = item.getAsFile();
      if (!blob) continue;
      return new File([blob], `clipboard-screenshot.${ext}`, { type: item.type });
    }
  }
  return null;
}
