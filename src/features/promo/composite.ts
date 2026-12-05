import { placeImage } from "./layout/layout";
import { loadImage } from "../../lib/canvas/export";
import type { PromoAsset, PromoCrop } from "./types";

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  return { canvas, context };
}

/** Fill the shot frame with the candidate; composite the original subject at 1:1. */
export async function composeSubject(
  foreground: PromoAsset,
  background: PromoAsset,
) {
  const [front, back] = await Promise.all([
    loadImage(foreground.path),
    loadImage(background.path),
  ]);
  const { canvas, context } = surface(front.naturalWidth, front.naturalHeight);
  const scale = Math.max(
    canvas.width / back.naturalWidth,
    canvas.height / back.naturalHeight,
  );
  const w = back.naturalWidth * scale;
  const h = back.naturalHeight * scale;
  context.drawImage(
    back,
    (canvas.width - w) / 2,
    (canvas.height - h) / 2,
    w,
    h,
  );
  context.drawImage(front, 0, 0);
  return canvas.toDataURL("image/png");
}

/** White retains source pixels. Alpha masks use opacity instead of luminance. */
export function maskToAlpha(
  pixels: Uint8ClampedArray,
  kind: "alpha" | "luminance",
) {
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha =
      kind === "alpha"
        ? pixels[i + 3]
        : Math.round(
            (pixels[i + 3] / 255) *
              (0.2126 * pixels[i] +
                0.7152 * pixels[i + 1] +
                0.0722 * pixels[i + 2]),
          );
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
    pixels[i + 3] = alpha;
  }
}

export async function extractSubject(
  source: PromoAsset,
  mask: HTMLCanvasElement,
) {
  const original = await loadImage(source.path);
  if (
    mask.width !== original.naturalWidth ||
    mask.height !== original.naturalHeight
  )
    throw new Error("maskSize");
  const { canvas, context } = surface(mask.width, mask.height);
  context.drawImage(original, 0, 0);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(mask, 0, 0);
  return canvas.toDataURL("image/png");
}

/** Invert destination-in for a previously saved cutout, so reopening an edge
 * with 50% opacity never multiplies the original alpha a second time. */
export function restoreMaskAlpha(
  cutout: Uint8ClampedArray,
  source: Uint8ClampedArray,
) {
  for (let i = 0; i < cutout.length; i += 4) {
    const original = source[i + 3];
    cutout[i + 3] = original
      ? Math.min(255, Math.round((cutout[i + 3] * 255) / original))
      : 0;
  }
  maskToAlpha(cutout, "alpha");
}

export async function frameImage(
  asset: PromoAsset,
  width: number,
  height: number,
  crop?: PromoCrop,
) {
  const image = await loadImage(asset.path);
  const { canvas, context } = surface(width, height);
  const { src, dst } = placeImage(
    image.naturalWidth,
    image.naturalHeight,
    width,
    height,
    crop,
  );
  context.drawImage(
    image,
    src.x,
    src.y,
    src.width,
    src.height,
    dst.x,
    dst.y,
    dst.width,
    dst.height,
  );
  return canvas.toDataURL("image/png");
}
