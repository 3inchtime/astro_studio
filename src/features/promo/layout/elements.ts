import { copyCanvasObjects, pasteCanvasObjects } from "../../../lib/canvas/clipboard";
import { createCanvasLayer, createImageObject, removeCanvasObjects } from "../../../lib/canvas/document";
import { reorderCanvasObjects } from "../../../lib/canvas/ordering";
import { normalizeTextStyle } from "../../../lib/canvas/text";
import type { CanvasDocumentContent, CanvasObject } from "../../../types";
import type { PromoAsset } from "../types";
import { reconcileCanvasEdit } from "./layoutEditing";
import type { PromoRole } from "./types";

export type InsertElement = "text" | "rectangle" | "image" | "logo";
export type EditElements = "duplicate" | "remove" | "forward" | "backward";

export function insertElement(
  content: CanvasDocumentContent,
  kind: InsertElement,
  label: string,
  image?: PromoAsset,
) {
  const promo = content.promo!;
  const layer = content.layers.find((l) => l.visible && !l.locked) ?? createCanvasLayer({ name: label });
  const { frame } = content;
  const unit = Math.min(frame.width, frame.height);
  const width = Math.max(1, Math.round(frame.width * (kind === "logo" ? 0.16 : 0.42)));
  const factor = image ? Math.min(width / image.width, (frame.height * 0.5) / image.height) : 1;
  const w = image ? Math.max(1, Math.round(image.width * factor)) : width;
  const h = image
    ? Math.max(1, Math.round(image.height * factor))
    : Math.max(8, Math.round(unit * (kind === "text" ? 0.1 : 0.18)));
  const geom = {
    id: crypto.randomUUID(),
    x: frame.x + Math.round((frame.width - w) / 2),
    y: frame.y + Math.round((frame.height - h) / 2),
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
  };
  const role: PromoRole = kind === "text" ? "body" : kind === "rectangle" ? "shape" : kind;
  let object: CanvasObject;
  if (kind === "text")
    object = {
      ...geom,
      ...normalizeTextStyle({}),
      type: "text",
      wrapText: true,
      text: label,
      fontSize: Math.max(6, Math.round(unit * 0.045)),
      color: "#252525",
    };
  else if (kind === "rectangle")
    object = { ...geom, type: "rectangle", color: "#555555", fill: "#b3b8c0", size: 0 };
  else {
    if (!image) throw Error("invalidLayout");
    object = createImageObject({
      ...geom,
      asset_id: image.id,
      image_path: image.path,
      original_width: image.width,
      original_height: image.height,
    });
  }
  const updated = { ...layer, objects: [...layer.objects, object] };
  const layers = content.layers.includes(layer)
    ? content.layers.map((l) => (l === layer ? updated : l))
    : [updated, ...content.layers];
  return {
    content: {
      ...content,
      layers,
      promo: {
        ...promo,
        layout: { ...promo.layout, roles: { ...promo.layout.roles, [object.id]: role } },
      },
    },
    ids: [object.id],
  };
}

export function editElements(content: CanvasDocumentContent, ids: string[], action: EditElements) {
  const promo = content.promo!;
  const wanted = new Set(ids);
  const found = content.layers.flatMap((layer) =>
    layer.objects.filter((o) => wanted.has(o.id)).map((object) => ({ layer, object })),
  );
  if (
    !wanted.size ||
    found.length !== wanted.size ||
    found.some(
      ({ layer, object }) =>
        !layer.visible || layer.locked || promo.layout.lockedIds.includes(object.id),
    )
  )
    throw Error("locked");
  if (action === "forward" || action === "backward")
    return { content: reorderCanvasObjects(content, ids, action), ids };
  if (promo.variants.some((v) => wanted.has(v.slotId))) throw Error("requiredHero");
  if (action === "remove")
    return { content: reconcileCanvasEdit(content, removeCanvasObjects(content, ids)), ids: [] };
  const clipboard = copyCanvasObjects(content, ids)!;
  const pasted = pasteCanvasObjects(content, clipboard, null);
  const idMap = new Map(clipboard.entries.map((e, i) => [e.object.id, pasted.pastedObjectIds[i]]));
  const roles = { ...promo.layout.roles };
  for (const [oldId, id] of idMap) if (roles[oldId]) roles[id] = roles[oldId];
  const groups = promo.layout.groups
    .filter((g) => g.objectIds.every((id) => wanted.has(id)))
    .map((g) => ({ ...g, id: crypto.randomUUID(), objectIds: g.objectIds.map((id) => idMap.get(id)!) }));
  return {
    content: {
      ...pasted.content,
      promo: {
        ...promo,
        layout: { ...promo.layout, roles, groups: [...promo.layout.groups, ...groups] },
      },
    },
    ids: pasted.pastedObjectIds,
  };
}
