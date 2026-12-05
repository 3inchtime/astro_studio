import { createCanvasLayer, createImageObject } from "../../../lib/canvas/document";
import { translateCanvasObjects } from "../../../lib/canvas/transforms";
import { CANVAS_FONTS, DEFAULT_TEXT_STYLE, normalizeTextStyle } from "../../../lib/canvas/text";
import type { CanvasDocumentContent, CanvasObject } from "../../../types";
import type { PromoAsset, PromoCrop } from "../types";
import {
  promoRoles,
  type BlueprintObject,
  type LayoutBlueprint,
  type LayoutLabels,
  type LayoutPatch,
  type PromoGroup,
} from "./types";

const identifier = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[a-zA-Z0-9_:-]{1,128}$/.test(v) &&
  !["__proto__", "constructor", "prototype"].includes(v);
const paint = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const range = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === "object" && !Array.isArray(v));

export function validateBlueprint(raw: unknown, assets: PromoAsset[]): LayoutBlueprint {
  if (
    !isRecord(raw) ||
    !range(raw.width, 64, 8192) ||
    !range(raw.height, 64, 8192) ||
    !Number.isInteger(raw.width) ||
    !Number.isInteger(raw.height) ||
    raw.width * raw.height > 16_777_216 ||
    !Array.isArray(raw.objects) ||
    !raw.objects.length ||
    raw.objects.length > 64
  )
    throw Error("invalidLayout");
  const ids = new Set<string>();
  const objects = raw.objects.map((o): BlueprintObject => {
    if (
      !isRecord(o) ||
      !identifier(o.id) ||
      ids.has(o.id) ||
      !promoRoles.some((r) => r === o.role) ||
      !["text", "rectangle", "image"].includes(String(o.type)) ||
      !range(o.x, -8192, 8192) ||
      !range(o.y, -8192, 8192) ||
      !range(o.width, 1, 8192) ||
      !range(o.height, 1, 8192) ||
      (o.color !== undefined && !paint(o.color)) ||
      (o.fill !== undefined && !paint(o.fill)) ||
      (o.type === "text" &&
        (typeof o.text !== "string" || o.text.length > 4096 || !range(o.fontSize, 6, 1024))) ||
      (o.type === "image" && !assets.some((a) => a.id === o.assetId)) ||
      (o.role === "hero" && o.type === "text")
    )
      throw Error("invalidLayout");
    ids.add(o.id);
    return {
      id: o.id,
      role: o.role as BlueprintObject["role"],
      type: o.type as BlueprintObject["type"],
      x: o.x,
      y: o.y,
      width: o.width,
      height: o.height,
      ...(o.type === "text" && {
        text: o.text as string,
        fontSize: o.fontSize as number,
      }),
      ...(paint(o.color) && { color: o.color }),
      ...(paint(o.fill) && { fill: o.fill }),
      ...(o.type === "image" && { assetId: o.assetId as string }),
    };
  });
  if (objects.filter((o) => o.role === "hero").length !== 1) throw Error("invalidLayout");
  if (raw.groups !== undefined && (!Array.isArray(raw.groups) || raw.groups.length > 64))
    throw Error("invalidLayout");
  const memberIds = new Set<string>();
  const groups: PromoGroup[] = (raw.groups ?? []).map((g: unknown) => {
    if (
      !isRecord(g) ||
      !identifier(g.id) ||
      ids.has(g.id) ||
      typeof g.name !== "string" ||
      !g.name.trim() ||
      g.name.length > 128 ||
      !Array.isArray(g.objectIds) ||
      !g.objectIds.length ||
      g.objectIds.some(
        (id) => !identifier(id) || !objects.some((o) => o.id === id) || memberIds.has(id),
      ) ||
      new Set(g.objectIds).size !== g.objectIds.length
    )
      throw Error("invalidLayout");
    ids.add(g.id);
    for (const id of g.objectIds) memberIds.add(id);
    return { id: g.id, name: g.name, objectIds: g.objectIds };
  });
  return { width: raw.width, height: raw.height, objects, groups };
}

export function localBlueprint(brief: string, labels: LayoutLabels): LayoutBlueprint {
  const dimensions = brief.match(/(\d{2,4})\s*[×xX*]\s*(\d{2,4})/);
  const w = Number(dimensions?.[1] ?? 1080),
    h = Number(dimensions?.[2] ?? 1440);
  const fields = new Map<string, string>();
  for (const part of brief.split(/[\n;；]/)) {
    const field = part.trim().match(/^([^:：]{1,20})[:：]\s*(.+)$/);
    if (field) fields.set(field[1].trim().toLowerCase(), field[2].trim());
  }
  const fieldValue = (...keys: string[]) =>
    keys.map((key) => fields.get(key.toLowerCase())).find(Boolean);
  const quoted = brief.match(/[“"「『《]([^”"」』》\n]+)[”"」』》]/)?.[1];
  const title =
    fieldValue(labels.title, "title", "标题", "標題") ||
    quoted ||
    brief
      .replace(/\d+\s*[×xX*]\s*\d+/g, "")
      .split(/[\n，,。;]/)[0]
      .trim() ||
    labels.title;
  const withLogo = /logo|brand mark|标志|標誌|标识|標識|ロゴ|로고/i.test(brief);
  const unit = Math.min(w, h),
    pad = Math.round(unit * 0.065);
  const text = (
    id: string,
    role: BlueprintObject["role"],
    value: string,
    y: number,
    size: number,
    color: string,
  ): BlueprintObject => ({
    id,
    role,
    type: "text",
    x: pad,
    y: Math.round(h * y),
    width: w - 2 * pad - (withLogo && role !== "title" ? Math.round(unit * 0.2) : 0),
    height: Math.ceil(size * 1.35),
    fontSize: size,
    text: value,
    color,
  });
  const blueprint = validateBlueprint(
    {
      width: w,
      height: h,
      objects: [
        {
          id: "paper",
          role: "shape",
          type: "rectangle",
          x: 0,
          y: 0,
          width: w,
          height: h,
          fill: "#f6f4ee",
        },
        {
          id: "hero",
          role: "hero",
          type: "rectangle",
          x: 0,
          y: 0,
          width: w,
          height: Math.round(h * 0.63),
          fill: "#d8dcd7",
        },
        ...(withLogo
          ? [
              {
                id: "logo",
                role: "logo",
                type: "rectangle",
                x: w - pad - Math.round(unit * 0.15),
                y: Math.round(h * 0.865),
                width: Math.round(unit * 0.15),
                height: Math.max(6, Math.round(unit * 0.055)),
                fill: "#d8dcd7",
              },
            ]
          : []),
        text("title", "title", title, 0.68, Math.max(12, Math.round(unit * 0.075)), "#232825"),
        text(
          "date",
          "detail",
          fieldValue(labels.detail, "date", "日期") ?? labels.detail,
          0.815,
          Math.max(9, Math.round(unit * 0.029)),
          "#303832",
        ),
        text(
          "address",
          "body",
          fieldValue(labels.body, "details", "address", "说明", "說明", "地址") ?? labels.body,
          0.875,
          Math.max(8, Math.round(unit * 0.025)),
          "#505a53",
        ),
      ],
      groups: [
        {
          id: "details",
          name: labels.group,
          objectIds: ["title", "date", "address"],
        },
      ],
    },
    [],
  );
  const side =
    /(?:主视觉|主視覺|主图|主圖)\s*(?:在|居|靠|放在)?\s*([左右])|(?:hero|(?:key )?visual|image)\s+(?:on (?:the )?)?(left|right)\b/i.exec(
      brief,
    );
  if (side) {
    const heroLeft = side[1] === "左" || side[2]?.toLowerCase() === "left";
    const heroWidth = Math.round(w * 0.55);
    const columnX = heroLeft ? heroWidth : 0;
    const margin = Math.round(Math.min(pad, (w - heroWidth) * 0.09));
    for (const object of blueprint.objects) {
      if (object.role === "hero")
        Object.assign(object, { x: heroLeft ? 0 : w - heroWidth, width: heroWidth, height: h });
      else if (object.type === "text") {
        const row = object.role === "title" ? 0.24 : object.role === "detail" ? 0.57 : 0.68;
        Object.assign(object, {
          x: columnX + margin,
          y: Math.round(h * row),
          width: w - heroWidth - 2 * margin,
        });
      } else if (object.role === "logo") Object.assign(object, { x: columnX + margin });
    }
  }
  return blueprint;
}

export function attachLayout(
  content: CanvasDocumentContent,
  spec: LayoutBlueprint,
  labels: LayoutLabels,
  assets: PromoAsset[] = [],
): CanvasDocumentContent {
  const draft = validateBlueprint(spec, assets);
  const reserved = new Set(content.layers.flatMap((l) => l.objects.map((o) => o.id)));
  const keys = new Map(
    draft.objects.map((o) => [o.id, reserved.has(o.id) ? crypto.randomUUID() : o.id]),
  );
  const layer = createCanvasLayer({ name: labels.group });
  layer.objects = draft.objects.map((o) => {
    const geom = {
      id: keys.get(o.id)!,
      x: o.x,
      y: o.y,
      width: o.width,
      height: o.height,
      opacity: 1,
      rotation: 0,
    };
    if (o.type === "text")
      return {
        ...geom,
        type: "text",
        ...normalizeTextStyle({}),
        wrapText: true,
        fontWeight: o.role === "title" ? "bold" : "normal",
        text: o.text!,
        fontSize: o.fontSize!,
        color: o.color ?? "#252525",
      };
    if (o.type === "image") {
      const asset = assets.find((a) => a.id === o.assetId)!;
      return createImageObject({
        ...geom,
        asset_id: asset.id,
        image_path: asset.path,
        original_width: asset.width,
        original_height: asset.height,
      });
    }
    return {
      ...geom,
      type: "rectangle",
      size: 0,
      color: "transparent",
      fill: o.fill ?? "#e5e6e4",
    };
  });
  const hero = draft.objects.find((o) => o.role === "hero")!;
  const source = assets.find((a) => a.id === hero.assetId);
  const slotId = keys.get(hero.id)!;
  const id = crypto.randomUUID();
  return {
    ...content,
    frame: {
      x: 0,
      y: 0,
      width: draft.width,
      height: draft.height,
      aspect: `${draft.width}:${draft.height}`,
    },
    layers: [layer, ...content.layers],
    promo: {
      schemaVersion: 1,
      layout: {
        groups: draft.groups.map((g) => ({
          ...g,
          objectIds: g.objectIds.map((key) => keys.get(key)!),
        })),
        roles: Object.fromEntries(draft.objects.map((o) => [keys.get(o.id)!, o.role])),
        lockedIds: [],
      },
      variants: [{ id, label: labels.version, slotId, ...(source && { source }) }],
      activeVariantId: id,
    },
  };
}

export function validatePatch(raw: unknown): LayoutPatch {
  if (
    !isRecord(raw) ||
    !Object.keys(raw).length ||
    Object.keys(raw).some(
      (k) =>
        ![
          ...Object.keys(DEFAULT_TEXT_STYLE),
          "wrapText",
          "rotation",
          "opacity",
          "dx",
          "dy",
          "width",
          "height",
          "text",
          "fontSize",
          "color",
          "fill",
        ].includes(k),
    )
  )
    throw Error("invalidPatch");
  for (const k of ["dx", "dy"]) if (k in raw && !range(raw[k], -8192, 8192)) throw Error("invalidPatch");
  for (const k of ["width", "height"])
    if (k in raw && !range(raw[k], 1, 8192)) throw Error("invalidPatch");
  if (
    ("text" in raw && (typeof raw.text !== "string" || raw.text.length > 4096)) ||
    ("wrapText" in raw && typeof raw.wrapText !== "boolean") ||
    ("rotation" in raw && !range(raw.rotation, -360, 360)) ||
    ("opacity" in raw && !range(raw.opacity, 0, 1)) ||
    ("fontFamily" in raw && !CANVAS_FONTS.some((f) => f.value === raw.fontFamily)) ||
    ("textAlign" in raw && !["left", "center", "right"].includes(String(raw.textAlign))) ||
    ("fontWeight" in raw && !["normal", "bold"].includes(String(raw.fontWeight))) ||
    ("fontStyle" in raw && !["normal", "italic"].includes(String(raw.fontStyle))) ||
    ("lineHeight" in raw && !range(raw.lineHeight, 0.5, 5)) ||
    ("letterSpacing" in raw && !range(raw.letterSpacing, -32, 128)) ||
    ("fontSize" in raw && !range(raw.fontSize, 6, 1024)) ||
    ("fill" in raw && !paint(raw.fill)) ||
    ("color" in raw && !paint(raw.color))
  )
    throw Error("invalidPatch");
  return raw as LayoutPatch;
}
export function applyPatch(
  content: CanvasDocumentContent,
  ids: string[],
  raw: LayoutPatch,
): CanvasDocumentContent {
  const patch = validatePatch(raw),
    names = new Set(ids);
  const targets = content.layers.flatMap((l) =>
    l.objects.filter((o) => names.has(o.id)).map((o) => ({ l, o })),
  );
  if (
    !names.size ||
    targets.length !== names.size ||
    targets.some(({ l, o }) => l.locked || !l.visible || content.promo?.layout.lockedIds.includes(o.id))
  )
    throw Error("locked");
  const { dx = 0, dy = 0, ...attrs } = patch;
  if (targets.length > 1 && Object.keys(attrs).length) throw Error("invalidPatch");
  const result = dx || dy ? translateCanvasObjects(content, ids, { dx, dy }) : content;
  return {
    ...result,
    layers: result.layers.map((l) => ({
      ...l,
      objects: l.objects.map((o) => {
        if (!names.has(o.id)) return o;
        for (const k of Object.keys(attrs))
          if (!(k in o) && !(o.type === "text" && (k in DEFAULT_TEXT_STYLE || k === "wrapText")))
            throw Error("invalidPatch");
        return { ...o, ...attrs } as CanvasObject;
      }),
    })),
  };
}

export function withVariantAsset(
  content: CanvasDocumentContent,
  id: string,
  asset: PromoAsset,
): CanvasDocumentContent {
  if (!content.promo) throw Error("invalidLayout");
  const promo = content.promo;
  return {
    ...content,
    promo: {
      ...promo,
      variants: promo.variants.map((v) =>
        v.id === id
          ? {
              ...v,
              source: asset,
              accepted: undefined,
              acceptedRequestId: undefined,
              acceptedImageId: undefined,
              foreground: undefined,
              cameraRevision: undefined,
              modelRevision: undefined,
            }
          : v,
      ),
    },
  };
}

export function projectPromoVariant(
  content: CanvasDocumentContent,
  variantId = content.promo?.activeVariantId,
): CanvasDocumentContent {
  if (content.promo?.schemaVersion !== 1) return content;
  const variant = content.promo.variants.find((v) => v.id === variantId);
  const asset = variant?.accepted ?? variant?.source;
  if (!variant || !asset) return content;
  return {
    ...content,
    layers: content.layers.map((layer) => ({
      ...layer,
      objects: layer.objects.map((o) => {
        if (o.id !== variant.slotId || !("width" in o)) return o;
        return createImageObject({
          id: o.id,
          x: o.x,
          y: o.y,
          width: o.width,
          height: o.height,
          rotation: o.rotation,
          opacity: o.opacity,
          asset_id: asset.id,
          image_path: asset.path,
          original_width: asset.width,
          original_height: asset.height,
        });
      }),
    })),
  };
}

export function slotCrop(
  content: CanvasDocumentContent,
  objectId: string,
  variantId = content.promo?.activeVariantId,
): PromoCrop | undefined {
  if (content.promo?.schemaVersion !== 1) return;
  const variant = content.promo.variants.find((v) => v.id === variantId && v.slotId === objectId);
  if (!variant) return;
  return !variant.accepted && variant.crop ? variant.crop : { fit: "cover", x: 0.5, y: 0.5 };
}

export function placeImage(
  imageWidth: number,
  imageHeight: number,
  width: number,
  height: number,
  crop: PromoCrop = { fit: "cover", x: 0.5, y: 0.5 },
) {
  if (crop.fit === "fill")
    return {
      src: { x: 0, y: 0, width: imageWidth, height: imageHeight },
      dst: { x: 0, y: 0, width, height },
    };
  const contain = crop.fit === "contain";
  const scale = contain
    ? Math.min(width / imageWidth, height / imageHeight)
    : Math.max(width / imageWidth, height / imageHeight);
  const srcW = contain ? imageWidth : width / scale,
    srcH = contain ? imageHeight : height / scale;
  const dstW = contain ? imageWidth * scale : width,
    dstH = contain ? imageHeight * scale : height;
  const x = Math.max(0, Math.min(1, crop.x)),
    y = Math.max(0, Math.min(1, crop.y));
  return {
    src: {
      x: (imageWidth - srcW) * x,
      y: (imageHeight - srcH) * y,
      width: srcW,
      height: srcH,
    },
    dst: {
      x: (width - dstW) * x,
      y: (height - dstH) * y,
      width: dstW,
      height: dstH,
    },
  };
}

/** Artwork shared by every view, e.g. a separately positioned brand mark. */
export function bindLayoutImage(
  content: CanvasDocumentContent,
  id: string,
  asset: PromoAsset,
): CanvasDocumentContent {
  const owner = content.layers.find((l) => l.objects.some((o) => o.id === id));
  if (!owner || owner.locked || !owner.visible || content.promo?.layout.lockedIds.includes(id))
    throw Error("locked");
  const existing = owner.objects.find((o) => o.id === id)!;
  if (!("width" in existing) || existing.type === "text") throw Error("invalidPatch");
  const scale = Math.min(existing.width / asset.width, existing.height / asset.height);
  const width = scale * asset.width,
    height = scale * asset.height;
  const image = createImageObject({
    id,
    asset_id: asset.id,
    image_path: asset.path,
    original_width: asset.width,
    original_height: asset.height,
    x: existing.x + (existing.width - width) / 2,
    y: existing.y + (existing.height - height) / 2,
    width,
    height,
    rotation: existing.rotation,
    opacity: existing.opacity,
  });
  return {
    ...content,
    layers: content.layers.map((l) =>
      l.id === owner.id ? { ...l, objects: l.objects.map((o) => (o.id === id ? image : o)) } : l,
    ),
  };
}

export function existingLayoutAssets(content: CanvasDocumentContent): PromoAsset[] {
  const assets = new Map<string, PromoAsset>();
  for (const layer of content.layers)
    for (const o of layer.objects)
      if (o.type === "image" && o.asset_id)
        assets.set(o.asset_id, {
          id: o.asset_id,
          path: o.image_path,
          width: o.original_width,
          height: o.original_height,
        });
  return [...assets.values()];
}

export interface TargetPatch {
  ids: string[];
  patch: LayoutPatch;
}

/** IDs come from the editor selection; the provider can split that selection into smaller edits. */
export function previewLayoutChanges(
  content: CanvasDocumentContent,
  selection: string[],
  response: unknown,
) {
  if (!isRecord(response)) throw Error("invalidPatch");
  const proposals: unknown = response.patches ?? [{ ids: selection, patch: response.patch }];
  if (!Array.isArray(proposals) || !proposals.length || proposals.length > 64)
    throw Error("invalidPatch");
  const allowed = new Set(selection);
  const edits: TargetPatch[] = proposals.map((entry) => {
    if (
      !isRecord(entry) ||
      !Array.isArray(entry.ids) ||
      !entry.ids.length ||
      entry.ids.length !== new Set(entry.ids).size ||
      !entry.ids.every((id: unknown) => typeof id === "string" && allowed.has(id))
    )
      throw Error("invalidPatch");
    return { ids: entry.ids, patch: validatePatch(entry.patch) };
  });
  return {
    edits,
    result: edits.reduce((snapshot, edit) => applyPatch(snapshot, edit.ids, edit.patch), content),
  };
}

/** Turn an authored canvas into a design without putting template artwork over it. */
export function useExistingArtwork(
  content: CanvasDocumentContent,
  labels: LayoutLabels,
  selected: string[],
) {
  const frame = content.frame;
  if (
    !range(frame.width, 1, 8192) ||
    !range(frame.height, 1, 8192) ||
    frame.width * frame.height > 16_777_216
  )
    throw Error("invalidLayout");
  const selectable = content.layers
    .filter((layer) => layer.visible && !layer.locked)
    .flatMap((layer) => layer.objects);
  const photos = selectable.filter(
    (o): o is Extract<CanvasObject, { type: "image" }> => o.type === "image" && !!o.asset_id,
  );
  const image =
    photos.find((o) => selected.includes(o.id)) ??
    photos.reduce<(typeof photos)[number] | undefined>(
      (best, o) => (!best || o.width * o.height > best.width * best.height ? o : best),
      undefined,
    );
  const id = crypto.randomUUID();
  const slotId = image?.id ?? crypto.randomUUID();
  const roles: Record<string, import("./types").PromoRole> = {};
  for (const layer of content.layers)
    for (const o of layer.objects)
      roles[o.id] = o.type === "text" ? "body" : o.type === "image" ? "image" : "shape";
  roles[slotId] = "hero";
  const layers = image
    ? content.layers
    : [
        ...content.layers,
        createCanvasLayer({
          name: labels.hero,
          objects: [
            {
              type: "rectangle",
              id: slotId,
              x: frame.x,
              y: frame.y,
              width: frame.width,
              height: frame.height,
              rotation: 0,
              opacity: 1,
              fill: "transparent",
              size: 0,
              color: "transparent",
            },
          ],
        }),
      ];
  const result: CanvasDocumentContent = {
    ...content,
    layers,
    promo: {
      schemaVersion: 1,
      activeVariantId: id,
      layout: { roles, groups: [], lockedIds: [] },
      variants: [
        {
          id,
          slotId,
          label: labels.version,
          ...(image && {
            source: {
              id: image.asset_id!,
              path: image.image_path,
              width: image.original_width,
              height: image.original_height,
            },
            crop: { fit: "fill", x: 0.5, y: 0.5 },
          }),
        },
      ],
    },
  };
  return result;
}
