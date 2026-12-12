import { canSaveImageGeometry, IMAGE_MODEL_CATALOG, isImageModelRetired } from "./modelCatalog";

function ratioForSize(size: string) {
  const [width, height] = size.split("x").map(Number);
  let a = width, b = height;
  while (b) [a, b] = [b, a % b];
  return `${width / a}:${height / a}`;
}

// Framing can precede the choice of model, including in a node workflow.
export const FRAME_ASPECTS = [...new Set(IMAGE_MODEL_CATALOG
  .filter(entry => !isImageModelRetired(entry))
  .flatMap(entry => {
    const caps = entry.parameterCapabilities;
    return caps.aspectRatios?.filter(ratio =>
      (caps.resolutions ?? [undefined]).some(tier => canSaveImageGeometry(entry, ratio, tier))
    ) ?? caps.sizes.filter(size => size !== "auto").map(ratioForSize);
  }))];

export function captureSize(aspect: string): [number, number] {
  const [w, h] = aspect.split(":").map(Number);
  // Preserve the two existing Full HD presets. Keep new captures near 1K
  // on the short side, capped at 2K on the long side even for panoramas.
  const unit = aspect === "16:9" || aspect === "9:16" ? 120
    : Math.floor(Math.min(1024 / Math.min(w, h), 2048 / Math.max(w, h)) / 16) * 16;
  return [w * unit, h * unit];
}
