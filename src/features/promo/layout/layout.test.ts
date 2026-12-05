import { describe, expect, it } from "vitest";
import { createCanvasDocumentContent, createCanvasLayer } from "../../../lib/canvas/document";
import {
  applyPatch,
  attachLayout,
  localBlueprint,
  projectPromoVariant,
  validateBlueprint,
  withVariantAsset,
} from "./layout";

const labels = {
  title: "Project",
  detail: "Date",
  body: "Address",
  hero: "Visual",
  group: "Details",
  version: "Front",
};
const create = () =>
  attachLayout(
    createCanvasDocumentContent(),
    localBlueprint("“Open House” 1080 × 1440", labels),
    labels,
  );
describe("campaign layout", () => {
  it("interprets fixed dimensions and quoted copy and assigns stable native object IDs", () => {
    const draft = create();
    expect(draft.frame).toMatchObject({ width: 1080, height: 1440 });
    expect(draft.layers.flatMap((x) => x.objects)).toContainEqual(
      expect.objectContaining({ id: "title", text: "Open House" }),
    );
    expect(draft.promo?.variants[0].slotId).toBe("hero");
  });
  it("rejects duplicate ids, nonfinite dimensions, unknown image assets and invalid groups", () => {
    const spec = localBlueprint("title", labels);
    expect(() =>
      validateBlueprint({ ...spec, objects: [...spec.objects, spec.objects[0]] }, []),
    ).toThrow();
    expect(() => validateBlueprint({ ...spec, width: Infinity }, [])).toThrow();
    expect(() =>
      validateBlueprint(
        {
          ...spec,
          objects: [
            ...spec.objects,
            {
              id: "photo",
              role: "logo",
              type: "image",
              x: 0,
              y: 0,
              width: 30,
              height: 30,
              assetId: "outside",
            },
          ],
        },
        [],
      ),
    ).toThrow();
    expect(() =>
      validateBlueprint(
        {
          ...spec,
          groups: [{ id: "g", name: "group", objectIds: ["missing"] }],
        },
        [],
      ),
    ).toThrow();
  });
  it("preserves existing artwork and rejects imported id collisions", () => {
    const original = create();
    const base = {
      ...original,
      promo: undefined,
      layers: original.layers.map((l) => ({ ...l, id: l.id + "old" })),
    };
    const next = attachLayout(base, localBlueprint("New", labels), labels);
    expect(new Set(next.layers.flatMap((l) => l.objects.map((o) => o.id))).size).toBe(
      next.layers.flatMap((l) => l.objects).length,
    );
    expect(next.layers.slice(-base.layers.length)).toEqual(base.layers);
  });
  it("moves the whole group in one operation and refuses any locked member", () => {
    const draft = create();
    const ids = draft.promo!.layout.groups[0].objectIds;
    const moved = applyPatch(draft, ids, { dy: -24 });
    const objects = (c: typeof draft) =>
      c.layers
        .flatMap((l) => l.objects)
        .filter((o) => ids.includes(o.id) && "y" in o)
        .map((o) => ("y" in o ? o.y : 0));
    expect(objects(moved)).toEqual(objects(draft).map((y) => y - 24));
    const locked = {
      ...draft,
      promo: {
        ...draft.promo!,
        layout: { ...draft.promo!.layout, lockedIds: [ids[0]] },
      },
    };
    expect(() => applyPatch(locked, ids, { dy: 10 })).toThrow();
    expect(() => applyPatch(draft, ids, { text: "Oops" })).toThrow();
    expect(draft.layers).not.toBe(moved.layers);
  });
  it("renders a version's accepted source without changing shared objects or other versions", () => {
    const draft = create();
    const variant = draft.promo!.variants[0];
    const photo = { id: "input", path: "input.png", width: 200, height: 100 };
    const next = withVariantAsset(draft, variant.id, photo);
    const accepted = { ...photo, id: "final", path: "final.png" };
    next.promo!.variants = [
      { ...next.promo!.variants[0], accepted },
      { id: "other", slotId: "hero", label: "Other" },
    ];
    const projected = projectPromoVariant(next);
    expect(projected.layers.flatMap((l) => l.objects).find((o) => o.id === "hero")).toMatchObject({
      type: "image",
      image_path: "final.png",
    });
    expect(
      projectPromoVariant(next, "other")
        .layers.flatMap((l) => l.objects)
        .find((o) => o.id === "hero"),
    ).toMatchObject({ type: "rectangle" });
    expect(draft.promo!.variants[0].source).toBeUndefined();
  });
  it("retains locked layer properties on a rejected write", () => {
    const draft = create();
    const locked = {
      ...draft,
      layers: draft.layers.map((l) => ({ ...l, locked: true })),
    };
    expect(() => applyPatch(locked, ["date"], { text: "Friday" })).toThrow();
    expect(createCanvasLayer().objects).toEqual([]);
  });
});

import { reconcileCanvasEdit, localChange } from "./layoutEditing";
it("preserves the last hero and locked objects across keyboard edits in the ordinary canvas", () => {
  const content = create();
  const drop = (id: string) => ({
    ...content,
    layers: content.layers.map((l) => ({
      ...l,
      objects: l.objects.filter((o) => o.id !== id),
    })),
  });
  expect(() => reconcileCanvasEdit(content, drop("hero"))).toThrow("requiredHero");
  expect(reconcileCanvasEdit(content, drop("date")).promo?.layout.roles.date).toBeUndefined();
  content.promo!.layout.lockedIds = ["date"];
  expect(() => reconcileCanvasEdit(content, drop("date"))).toThrow("locked");
  expect(localChange("信息区整体上移 24 像素")).toEqual({ dy: -24 });
});

import { placeImage, slotCrop } from "./layout";
it("keeps all pixels when fitting and applies explicit crop alignment to a source only", () => {
  expect(placeImage(100, 200, 100, 100, { fit: "contain", x: 1, y: 0 })).toEqual({
    src: { x: 0, y: 0, width: 100, height: 200 },
    dst: { x: 50, y: 0, width: 50, height: 100 },
  });
  expect(placeImage(100, 200, 100, 100, { fit: "cover", x: 0.5, y: 1 }).src).toEqual({
    x: 0,
    y: 100,
    width: 100,
    height: 100,
  });
  const doc = create();
  const v = doc.promo!.variants[0];
  v.crop = { fit: "cover", x: 1, y: 0 };
  expect(slotCrop(doc, "hero")).toEqual(v.crop);
  v.accepted = { id: "accepted", path: "a.png", width: 100, height: 100 };
  expect(slotCrop(doc, "hero")).toEqual({ fit: "cover", x: 0.5, y: 0.5 });
});

import { bindLayoutImage, existingLayoutAssets } from "./layout";
it("binds an imported Logo to the shared layout while retaining its independent position and lock", () => {
  const base = createCanvasDocumentContent();
  const draft = attachLayout(base, localBlueprint("“手机” Logo 900 × 1200", labels), labels);
  const asset = {
    id: "official-logo",
    path: "/logos/official.png",
    width: 200,
    height: 100,
  };
  const updated = bindLayoutImage(draft, "logo", asset);
  expect(updated.layers.flatMap((l) => l.objects).find((o) => o.id === "logo")).toMatchObject({
    type: "image",
    asset_id: asset.id,
  });
  expect(existingLayoutAssets(updated)).toEqual([asset]);
  updated.promo!.layout.lockedIds = ["logo"];
  expect(() => bindLayoutImage(updated, "logo", asset)).toThrow("locked");
});

it("applies targeted changes to a selected block as one proposal, rejecting any outside ID", async () => {
  const { previewLayoutChanges } = await import("./layout");
  const doc = create();
  const proposal = {
    patches: [
      { ids: ["title"], patch: { text: "Revised title" } },
      { ids: ["date"], patch: { fontSize: 36, dy: 12 } },
    ],
  };
  const { result } = previewLayoutChanges(doc, ["title", "date"], proposal);
  expect(result.layers[0].objects.find((o) => o.id === "title")).toMatchObject({
    text: "Revised title",
  });
  expect(result.layers[0].objects.find((o) => o.id === "date")).toMatchObject({ fontSize: 36 });
  expect(() => previewLayoutChanges(doc, ["title"], proposal)).toThrow("invalidPatch");
  expect(doc.layers[0].objects.find((o) => o.id === "title")).toMatchObject({ text: "Open House" });
});

it("keeps numeric formatting instructions out of user copy", () => {
  expect(localChange("字号改成 36", "text")).toEqual({ fontSize: 36 });
  expect(localChange("颜色改为 #aabbcc", "text")).toEqual({ color: "#aabbcc" });
  expect(localChange("填充色改为 #aabbcc", "rectangle")).toEqual({ fill: "#aabbcc" });
  expect(localChange("up 24 px and change the font", "text")).toBeUndefined();
});

it("uses supplied copy and an explicit image column while offline", () => {
  const plan = localBlueprint(
    "1600 × 900；标题：椅子的结构；日期：12 月 18 日；地址：上海；主视觉靠右",
    labels,
  );
  const hero = plan.objects.find((o) => o.role === "hero")!;
  expect(hero.x).toBeGreaterThan(0);
  expect(hero.x + hero.width).toBe(1600);
  expect(plan.objects.find((o) => o.role === "detail")?.text).toBe("12 月 18 日");
  expect(plan.objects.find((o) => o.role === "body")?.text).toBe("上海");
  const title = plan.objects.find((o) => o.role === "title")!;
  expect(title.text).toBe("椅子的结构");
  expect(title.x + title.width).toBeLessThanOrEqual(hero.x);
});

it("retains the original frame, stacking, and image stretch when upgrading existing artwork", async () => {
  const { useExistingArtwork, placeImage, slotCrop } = await import("./layout");
  const { createImageObject } = await import("../../../lib/canvas/document");
  const original = createCanvasDocumentContent();
  const image = createImageObject({
    id: "original-photo",
    asset_id: "a",
    image_path: "photos/a.png",
    width: 75,
    height: 90,
    original_width: 80,
    original_height: 50,
  });
  original.layers[0].objects.push(image);
  const upgraded = useExistingArtwork(original, labels, [image.id]);
  expect(upgraded.layers).toBe(original.layers);
  expect(upgraded.frame).toBe(original.frame);
  expect(upgraded.promo!.variants[0].slotId).toBe(image.id);
  expect(placeImage(80, 50, 75, 90, slotCrop(upgraded, image.id))).toEqual({
    src: { x: 0, y: 0, width: 80, height: 50 },
    dst: { x: 0, y: 0, width: 75, height: 90 },
  });
  original.layers[0].locked = true;
  const locked = useExistingArtwork(original, labels, []);
  expect(locked.layers[0]).toBe(original.layers[0]);
  expect(locked.promo!.variants[0].slotId).not.toBe(image.id);
});
