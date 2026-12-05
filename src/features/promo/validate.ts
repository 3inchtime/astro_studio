import type { CanvasDocumentContent } from "../../types";
import type {
  PromoAsset,
  PromoCrop,
  PromoTarget,
  ProductionDraft,
} from "./types";
import { promoRoles } from "./layout/types";
import { validStoredModel } from "./model/types";

const nonempty = (value: unknown) =>
  typeof value === "string" && value.length > 0;
const dimension = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0;
function validAsset(asset: PromoAsset) {
  return (
    asset &&
    nonempty(asset.id) &&
    typeof asset.path === "string" &&
    dimension(asset.width) &&
    dimension(asset.height)
  );
}
function validCrop(crop?: PromoCrop) {
  return (
    crop === undefined ||
    (crop &&
      ["cover", "contain", "fill"].includes(crop.fit) &&
      [crop.x, crop.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
  );
}
function validProductionDraft(draft: ProductionDraft) {
  return (
    !!draft &&
    ["concept", "preserve"].includes(draft.mode) &&
    typeof draft.brief === "string" &&
    [
      draft.model,
      draft.providerProfileId,
      draft.output,
      draft.resolution,
    ].every((v) => v === undefined || nonempty(v)) &&
    (draft.reference === undefined || validAsset(draft.reference))
  );
}
function validTarget(target: PromoTarget) {
  return (
    target &&
    nonempty(target.variantId) &&
    nonempty(target.slotId) &&
    dimension(target.width) &&
    dimension(target.height) &&
    validCrop(target.crop) &&
    ["concept", "preserve"].includes(target.mode) &&
    validAsset(target.source) &&
    (target.mode !== "preserve" || !!target.foreground) &&
    [
      target.inputImage,
      target.inputForeground,
      target.foreground,
      target.styleReference,
    ].every((a) => a === undefined || validAsset(a))
  );
}

/** Called on untrusted persisted data, before either renderer follows an ID.
 * A frame with damaged metadata can still show its saved thumbnail. */
export function readablePromo(content: CanvasDocumentContent): boolean {
  if (
    content.generation_requests &&
    (!Array.isArray(content.generation_requests) ||
      !content.generation_requests.every(
        (req) =>
          req &&
          (req.promoTarget === undefined ||
            (nonempty(req.request_id) && validTarget(req.promoTarget))) &&
          (req.promoCandidates === undefined ||
            (Array.isArray(req.promoCandidates) &&
              req.promoTarget &&
              req.promoCandidates.every(
                (c) =>
                  c &&
                  c.requestId === req.request_id &&
                  c.imageId === c.image?.id &&
                  validAsset(c.image),
              ))),
      ))
  )
    return false;
  const p = content.promo;
  if (!p) return true;
  if (
    p.schemaVersion !== 1 ||
    !p.layout ||
    !Array.isArray(p.variants) ||
    !p.variants.length
  )
    return false;
  const { roles, groups, lockedIds } = p.layout;
  if (
    !roles ||
    typeof roles !== "object" ||
    Array.isArray(roles) ||
    !Array.isArray(groups) ||
    !Array.isArray(lockedIds)
  )
    return false;
  const ids = new Set(
    content.layers.flatMap((layer) => layer.objects.map((o) => o.id)),
  );
  const known = (id: unknown) => typeof id === "string" && ids.has(id);
  const groupIds = new Set<string>();
  if (
    !Object.entries(roles).every(
      ([id, role]) => known(id) && promoRoles.includes(role),
    ) ||
    !lockedIds.every(known) ||
    !groups.every((g) => {
      if (
        !g ||
        !nonempty(g.id) ||
        groupIds.has(g.id) ||
        typeof g.name !== "string" ||
        !Array.isArray(g.objectIds) ||
        !g.objectIds.every(known)
      )
        return false;
      groupIds.add(g.id);
      return true;
    })
  )
    return false;
  const variantIds = new Set<string>();
  if (
    !p.variants.every((v) => {
      if (
        !v ||
        !nonempty(v.id) ||
        !validCrop(v.crop) ||
        (v.productionDraft !== undefined &&
          !validProductionDraft(v.productionDraft)) ||
        ![v.source, v.accepted, v.foreground].every(
          (a) => a === undefined || validAsset(a),
        ) ||
        typeof v.label !== "string" ||
        variantIds.has(v.id) ||
        !known(v.slotId)
      )
        return false;
      variantIds.add(v.id);
      return true;
    }) ||
    !variantIds.has(p.activeVariantId)
  )
    return false;
  return p.model === undefined || validStoredModel(p.model);
}
