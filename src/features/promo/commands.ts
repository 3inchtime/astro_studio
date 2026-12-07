import i18n from "../../i18n";
import { generationErrorMessage } from "../../lib/generationMessages";
import { Channel, invoke } from "@tauri-apps/api/core";
import { pendingDesignLlmSelection } from "../llm/commands";
import { hasTauriRuntime } from "../../lib/desktop";
import { importCanvasAsset } from "../canvas/commands";
import { pickSourceImages } from "../assets/commands";
import { readImageSize } from "../../lib/canvas/export";
import type { PromoAsset } from "./types";

function proposalError(error: unknown): Error {
  const wire =
    error && typeof error === "object"
      ? (error as {
          kind?: string;
          detail?: { reason?: string; status?: number };
        })
      : {};
  const message = generationErrorMessage(error);
  let key = "promoLayout.proposalFailed";
  const status = wire.kind === "Api" ? wire.detail?.status : undefined;
  if (
    message &&
    [
      "designLlmUnavailable",
      "designLlmVision",
      "designLlmAutomaticMissing",
    ].includes(message)
  ) {
    key = "promoLayout." + message;
  } else if (wire.kind === "CredentialUnavailable") {
    key = "credentials.unavailable";
  } else if (wire.kind === "Network") {
    key =
      wire.detail?.reason === "Provider request timed out."
        ? "promoLayout.proposalTimedOut"
        : wire.detail?.reason === "Invalid provider request configuration."
          ? "diagnostics.codes.invalid_config"
          : "diagnostics.codes.connection_failed";
  } else if (status === 401 || status === 403) {
    key = "promoLayout.proposalAuth";
  } else if (status === 429) {
    key = "diagnostics.codes.rate_limited";
  } else if (status === 408 || status === 504) {
    key = "promoLayout.proposalTimedOut";
  } else if (status === 404) {
    key = "promoLayout.proposalCheckModel";
  } else if (typeof status === "number" && status >= 500 && status <= 599) {
    key = "promoLayout.proposalUnavailable";
  } else if (
    (typeof status === "number" && status >= 200 && status < 300) ||
    [
      "The provider returned invalid poster JSON",
      "The provider returned an invalid poster proposal",
      "Poster proposal exceeds the supported size",
    ].includes(message ?? "")
  ) {
    key = "promoLayout.proposalInvalidResponse";
  }
  // Never render an untrusted endpoint, raw response body, or serialized native error.
  const prefix =
    typeof status === "number" &&
    Number.isInteger(status) &&
    status >= 400 &&
    status <= 599
      ? `HTTP ${status} · `
      : "";
  return new Error(prefix + i18n.t(key));
}

export async function proposePromo<T>(
  kind: "layout" | "patch" | "model",
  instruction: string,
  context: Record<string, unknown>,
  imagePaths: string[] = [],
  onOutput?: (delta: string) => void,
  renderPngs?: string[],
  modelingServiceId?: string,
): Promise<T> {
  if (!hasTauriRuntime())
    return Promise.reject(
      new Error("AI proposals require a configured desktop provider."),
    );
  try {
    await pendingDesignLlmSelection(kind === "model" ? "modeling" : "layout");
  } catch {
    throw new Error(i18n.t("settings.llm.saveError"));
  }
  return invoke<T>("propose_promo", {
    kind,
    instruction,
    context,
    imagePaths,
    ...(renderPngs?.length && { renderPngs }),
    ...(modelingServiceId && { modelingServiceId }),
    ...(onOutput && { output: new Channel<string>(onOutput) }),
  }).catch((error: unknown) => {
    throw proposalError(error);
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
      }).catch(() => {
        throw new Error(i18n.t("studio.saveImageFailed"));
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
