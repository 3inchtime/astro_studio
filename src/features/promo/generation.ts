import type { CanvasDocumentContent } from "../../types";
import type {
  PromoAsset,
  PromoRenderMode,
  PromoTarget,
  PromoVariant,
} from "./types";

export function findSlot(content: CanvasDocumentContent, slotId: string) {
  for (const layer of content.layers) {
    const object = layer.objects.find((o) => o.id === slotId);
    if (object && "width" in object) return object;
  }
}

export function makeTarget(
  content: CanvasDocumentContent,
  variant: PromoVariant,
  mode: PromoRenderMode,
): PromoTarget {
  const slot = findSlot(content, variant.slotId);
  if (!slot || !variant.source) throw new Error("missingSource");
  const { source, foreground } = variant;
  if (
    mode === "preserve" &&
    (!foreground ||
      source.width !== foreground.width ||
      source.height !== foreground.height)
  ) {
    throw new Error("missingForeground");
  }
  return {
    ...(variant.crop && { crop: { ...variant.crop } }),
    variantId: variant.id,
    slotId: variant.slotId,
    width: slot.width,
    height: slot.height,
    mode,
    source: { ...source },
    ...(mode === "preserve" && foreground && { foreground: { ...foreground } }),
    modelRevision: variant.modelRevision,
    cameraRevision: variant.cameraRevision,
  };
}

export function targetStatus(
  content: CanvasDocumentContent,
  target: PromoTarget,
): "missing" | "changed" | "current" {
  const variant = content.promo?.variants.find(
    (v) => v.id === target.variantId && v.slotId === target.slotId,
  );
  const slot = findSlot(content, target.slotId);
  if (!variant || !slot) return "missing";
  if (
    (target.crop?.fit ?? "cover") !== (variant.crop?.fit ?? "cover") ||
    (target.crop?.x ?? 0.5) !== (variant.crop?.x ?? 0.5) ||
    (target.crop?.y ?? 0.5) !== (variant.crop?.y ?? 0.5) ||
    (target.modelRevision &&
      content.promo?.model?.activeRevision &&
      content.promo.model.activeRevision !== target.modelRevision) ||
    variant.source?.id !== target.source.id ||
    slot.width !== target.width ||
    slot.height !== target.height ||
    variant.cameraRevision !== target.cameraRevision ||
    variant.modelRevision !== target.modelRevision ||
    (target.mode === "preserve" &&
      variant.foreground?.id !== target.foreground?.id)
  )
    return "changed";
  return "current";
}

export function adoptCandidate(
  content: CanvasDocumentContent,
  target: PromoTarget,
  asset: PromoAsset,
  requestId?: string,
  imageId?: string,
): CanvasDocumentContent {
  const promo = content.promo;
  if (!promo || targetStatus(content, target) !== "current") return content;
  if (
    promo.layout.lockedIds.includes(target.slotId) ||
    content.layers.some(
      (l) => l.locked && l.objects.some((o) => o.id === target.slotId),
    )
  )
    return content;
  return {
    ...content,
    promo: {
      ...promo,
      variants: promo.variants.map((v) =>
        v.id === target.variantId
          ? {
              ...v,
              accepted: asset,
              acceptedRequestId: requestId,
              acceptedImageId: imageId,
            }
          : v,
      ),
    },
  };
}

/** Select a supported frame. Log-ratio error is symmetric for portrait and
 * landscape. Prefer similar area when two presets share the same aspect. */
export function targetGenerationSize(
  caps: import("../../types").ImageModelCatalogEntry["parameterCapabilities"],
  target: Pick<PromoTarget, "width" | "height">,
) {
  const ratio = target.width / target.height;
  const closest = <T extends string>(
    choices: readonly T[],
    delimiter: string,
  ) => {
    return choices
      .map((label) => ({ label, values: label.split(delimiter).map(Number) }))
      .filter(({ values: [w, h] }) => w > 0 && h > 0)
      .map(({ label, values: [w, h] }) => ({
        label,
        error: Math.abs(Math.log(w / h / ratio)),
        area: Math.abs(Math.log((w * h) / (target.width * target.height))),
      }))
      .sort((a, b) => a.error - b.error || a.area - b.area)[0]?.label;
  };
  if (caps.aspectRatios?.length)
    return { aspectRatio: closest(caps.aspectRatios, ":") };
  const size = closest(caps.sizes, "x");
  return size ? { size } : {};
}

/** An earlier candidate can become the source of a new version of the current slot. */
export function reuseCandidate(
  content: CanvasDocumentContent,
  destination: Pick<PromoVariant, "id" | "slotId">,
  candidate: import("./types").PromoCandidate,
  source: PromoAsset,
  id: string,
  label: string,
): CanvasDocumentContent {
  const promo = content.promo;
  const current = promo?.variants.find((v) => v.id === destination.id);
  if (
    !promo ||
    !current ||
    current.slotId !== destination.slotId ||
    promo.activeVariantId !== destination.id ||
    !findSlot(content, current.slotId) ||
    promo.layout.lockedIds.includes(current.slotId) ||
    content.layers.some(
      (l) => l.locked && l.objects.some((o) => o.id === current.slotId),
    ) ||
    !content.generation_requests?.some(
      (r) =>
        r.request_id === candidate.requestId &&
        r.promoCandidates?.some(
          (c) =>
            c.imageId === candidate.imageId &&
            c.image.id === candidate.image.id,
        ),
    )
  )
    return content;
  return {
    ...content,
    promo: {
      ...promo,
      activeVariantId: id,
      variants: [
        ...promo.variants,
        { id, slotId: current.slotId, label, source },
      ],
    },
  };
}

export function promoProviderPrompt(
  content: CanvasDocumentContent,
  target: PromoTarget,
  brief: string,
) {
  const notes: string[] = [];
  if (target.mode === "preserve") {
    notes.push(
      "Create a background plate using the first image for camera angle, framing and the subject’s position. Leave out the foreground subject; its original cutout will be composited separately.",
    );
  } else {
    const features = content.promo?.model?.revisions.find(
      (rev) => rev.id === target.modelRevision,
    )?.features;
    if (features?.length)
      notes.push(
        "Retain these features of the subject: " + features.join(", ") + ".",
      );
  }
  if (target.styleReference)
    notes.push(
      "Use the second image as a style reference. Keep the framing of the first image.",
    );
  return [brief, ...notes].join("\n\n");
}
