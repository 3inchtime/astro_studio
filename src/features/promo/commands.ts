import i18n from "../../i18n";
import { generationErrorMessage } from "../../lib/generationMessages";
import { invoke } from "@tauri-apps/api/core";
import { hasTauriRuntime } from "../../lib/desktop";
import { importCanvasAsset } from "../canvas/commands";
import { pickSourceImages } from "../assets/commands";
import { readImageSize } from "../../lib/canvas/export";
import type { PromoAsset } from "./types";

export function proposePromo<T>(
  kind: "layout" | "patch" | "model",
  instruction: string,
  context: Record<string, unknown>,
  imagePaths: string[] = [],
): Promise<T> {
  if (!hasTauriRuntime())
    return Promise.reject(
      new Error("AI proposals require a configured desktop provider."),
    );
  return invoke<T>("propose_promo", { kind, instruction, context, imagePaths }).catch((error: unknown) => {
    const message = generationErrorMessage(error);
    if (message && ["designLlmUnavailable", "designLlmVision", "designLlmAutomaticMissing"].includes(message)) {
      throw new Error(i18n.t("promoLayout." + message));
    }
    if (message) throw new Error(message);
    throw error;
  });
}

/** Measure the data URL directly; native file conversion is only for managed paths. */
export async function savePromoImage(
  documentId: string,
  pngBase64: string,
): Promise<PromoAsset> {
  const image = new Image();
  image.src = pngBase64;
  await image.decode();
  const asset = hasTauriRuntime()
    ? await invoke<{ id: string; file_path: string }>("save_promo_image", {
        documentId,
        pngBase64,
      })
    : { id: crypto.randomUUID(), file_path: pngBase64 };
  return {
    id: asset.id,
    path: asset.file_path,
    width: image.naturalWidth,
    height: image.naturalHeight,
  };
}

export async function pickPromoImage(): Promise<PromoAsset | undefined> {
  const [path] = await pickSourceImages();
  if (!path) return;
  const asset = hasTauriRuntime()
    ? await importCanvasAsset(path)
    : { id: crypto.randomUUID(), file_path: path };
  return {
    id: asset.id,
    path: asset.file_path,
    ...(await readImageSize(asset.file_path)),
  };
}

export async function preparePromoInputs(
  documentId: string,
  target: import("./types").PromoTarget,
) {
  if (target.inputImage && (!target.foreground || target.inputForeground))
    return target;
  const { frameImage } = await import("./composite");
  const w = Math.max(1, Math.round(target.width)),
    h = Math.max(1, Math.round(target.height));
  if (w * h > 16_777_216)
    throw new Error("Frame exceeds the maximum export area.");
  async function rasterize(asset: PromoAsset) {
    return asset.width === w && asset.height === h
      ? asset
      : savePromoImage(documentId, await frameImage(asset, w, h, target.crop));
  }
  const [inputImage, inputForeground] = await Promise.all([
    target.inputImage ?? rasterize(target.source),
    target.inputForeground ??
      (target.foreground ? rasterize(target.foreground) : undefined),
  ]);
  return { ...target, inputImage, inputForeground };
}
