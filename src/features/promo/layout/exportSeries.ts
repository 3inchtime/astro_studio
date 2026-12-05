import { invoke } from "@tauri-apps/api/core";
import { hasTauriRuntime } from "../../../lib/desktop";
import { exportCanvasFrame } from "../../../lib/canvas/export";
import type { CanvasDocumentContent } from "../../../types";

const maxSeriesBytes = 128 * 1024 * 1024;

function fileStem(value: string) {
  const sanitized = value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/^[. ]+|[. ]+$/g, "");
  return Array.from(sanitized).slice(0, 48).join("") || "Design";
}

function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}

export async function exportDesign(content: CanvasDocumentContent, title: string, allViews: boolean) {
  const promo = content.promo!;
  const titleStem = fileStem(title);
  if (!allViews) {
    const view = promo.variants.find((v) => v.id === promo.activeVariantId)!;
    const png = await exportCanvasFrame(content, { variantId: view.id });
    const name = fileStem(title + " – " + view.label) + ".png";
    if (hasTauriRuntime())
      return invoke<boolean>("export_promo_png", { pngBase64: png, suggestedName: name });
    download(png, name);
    return true;
  }
  // Use the same content snapshot for every view, even if editing continues during export.
  const entries: { name: string; png: string }[] = [];
  let total = 0;
  for (const [i, view] of promo.variants.entries()) {
    const png = await exportCanvasFrame(content, { variantId: view.id });
    total += Math.ceil(png.length * 0.75);
    if (total > maxSeriesBytes) throw Error("seriesTooLarge");
    entries.push({ name: String(i + 1).padStart(2, "0") + " - " + fileStem(view.label) + ".png", png });
  }
  const name = titleStem + ".zip";
  if (hasTauriRuntime()) return invoke<boolean>("export_promo_series", { entries, suggestedName: name });
  const { zipSync } = await import("fflate");
  const files: Record<string, Uint8Array> = {};
  for (const entry of entries) {
    const raw = atob(entry.png.slice(entry.png.indexOf(",") + 1));
    files[entry.name] = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }
  const data = zipSync(files, { level: 0 });
  const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: "application/zip" }));
  try {
    download(url, name);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return true;
}
