import type { CanvasDocumentContent, CanvasObject } from "../../../types";
import type { LayoutPatch } from "./types";

export function changeLock(
  content: CanvasDocumentContent,
  ids: string[],
  lock: boolean,
): CanvasDocumentContent {
  const promo = content.promo!;
  const next = new Set(promo.layout.lockedIds);
  for (const id of ids) {
    if (lock) next.add(id);
    else next.delete(id);
  }
  return {
    ...content,
    promo: { ...promo, layout: { ...promo.layout, lockedIds: [...next] } },
  };
}

export function groupSelection(
  content: CanvasDocumentContent,
  ids: string[],
  name: string,
): CanvasDocumentContent {
  const promo = content.promo!;
  if (
    ids.length < 2 ||
    ids.some(
      (id) =>
        promo.layout.lockedIds.includes(id) ||
        content.layers.some((l) => l.locked && l.objects.some((o) => o.id === id)),
    )
  )
    throw Error("locked");
  const selected = new Set(ids);
  const groups = promo.layout.groups
    .map((g) => ({
      ...g,
      objectIds: g.objectIds.filter((id) => !selected.has(id)),
    }))
    .filter((g) => g.objectIds.length);
  groups.push({ id: crypto.randomUUID(), name, objectIds: [...selected] });
  return {
    ...content,
    promo: { ...promo, layout: { ...promo.layout, groups } },
  };
}

/** Offline shortcuts only consume explicit text, pixel offsets, sizes or hex colors. */
export function localChange(
  instruction: string,
  target?: CanvasObject["type"],
): LayoutPatch | undefined {
  const value = instruction.trim();
  // Only consume a complete instruction locally. Composite instructions belong to the model.
  const color = value.match(
    /^(?:把|将|將)?(?:文字颜色|文字顏色|颜色|顏色|背景色|填充色|(?:text |fill )?colou?r)\s*(?:改为|改成|改為|设为|設為|to|=|:|：)?\s*(#[a-f0-9]{6})$/i,
  );
  if (color && (target === "text" || target === "rectangle" || target === "ellipse"))
    return target === "text" ? { color: color[1] } : { fill: color[1] };
  const size = value.match(
    /^(?:字号|字號|字级|字級|font size)\s*(?:改为|改成|改為|设为|設為|to|=|:|：)?\s*(\d+(?:\.\d+)?)\s*(?:px|像素)?$/i,
  );
  if (size) return { fontSize: Number(size[1]) };
  const offset =
    value.match(
      /^(?:(?:信息区|資訊區|选区|選區|区块|區塊|标题|標題|元素|整体|整體)\s*)*(?:向|往)?(上|下|左|右)(?:移动|移動|移)?\s*(\d+(?:\.\d+)?)\s*(?:px|像素)?$/i,
    ) ??
    value.match(/^(?:move\s+)?(up|down|left|right)\s+(?:by\s+)?(\d+(?:\.\d+)?)\s*(?:px|pixels?)?$/i);
  if (offset) {
    const amount = Number(offset[2]);
    switch (offset[1].toLowerCase()) {
      case "left":
      case "左":
        return { dx: -amount };
      case "right":
      case "右":
        return { dx: amount };
      case "up":
      case "上":
        return { dy: -amount };
      default:
        return { dy: amount };
    }
  }
  const text = value.match(
    /^(?:(?:把|將|将)?(?:文字|文本|文案|标题|標題)\s*)?(?:改成|改为|改為|修改为|修改為|设置为|設置為|設為|set (?:the )?text to|change (?:the )?text to)\s*[“"「『]?([^”"」』]+)[”"」』]?$/i,
  );
  return text ? { text: text[1].trim() } : undefined;
}

/** Keep the generic Konva editor and its existing tools safe for campaign documents. */
export function reconcileCanvasEdit(
  previous: CanvasDocumentContent,
  next: CanvasDocumentContent,
): CanvasDocumentContent {
  const promo = previous.promo;
  if (!promo || previous === next) return next;
  const before = previous.layers.flatMap((l) => l.objects),
    after = new Map(next.layers.flatMap((l) => l.objects).map((o) => [o.id, o]));
  for (const id of promo.layout.lockedIds) {
    const a = before.find((o) => o.id === id),
      b = after.get(id);
    if (a !== b && JSON.stringify(a) !== JSON.stringify(b)) throw Error("locked");
  }
  const variants = promo.variants.filter((v) => after.has(v.slotId));
  if (!variants.length) throw Error("requiredHero");
  const groups = promo.layout.groups
    .map((g) => ({
      ...g,
      objectIds: g.objectIds.filter((id) => after.has(id)),
    }))
    .filter((g) => g.objectIds.length > 0);
  const roles = Object.fromEntries(Object.entries(promo.layout.roles).filter(([id]) => after.has(id)));
  return {
    ...next,
    promo: {
      ...promo,
      variants,
      activeVariantId: variants.some((v) => v.id === promo.activeVariantId)
        ? promo.activeVariantId
        : variants[0].id,
      layout: {
        ...promo.layout,
        groups,
        roles,
        lockedIds: promo.layout.lockedIds.filter((id) => after.has(id)),
      },
    },
  };
}
