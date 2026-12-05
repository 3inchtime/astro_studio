import { describe, expect, it } from "vitest";
import {
  createCanvasDocumentContent,
  sanitizeCanvasDocumentContent,
} from "../../lib/canvas/document";
import { completeCanvasGeneration } from "../../lib/canvas/generation";
import {
  adoptCandidate,
  reuseCandidate,
  promoProviderPrompt,
  makeTarget,
  targetGenerationSize,
  targetStatus,
} from "./generation";
import type { CanvasDocumentContent, GeneratedImage } from "../../types";
import { createSubject } from "./model/types";
import type { PromoVariant } from "./types";

function fixture() {
  const variant: PromoVariant = {
    id: "street",
    slotId: "hero",
    label: "Street",
    source: { id: "base", path: "/base.png", width: 40, height: 30 },
    cameraRevision: "camera-1",
  };
  const doc: CanvasDocumentContent = createCanvasDocumentContent();
  doc.layers[0].objects.push({
    type: "rectangle",
    id: "hero",
    width: 40,
    height: 30,
    x: 2,
    y: 3,
    rotation: 0,
    opacity: 1,
    color: "red",
    size: 0,
    fill: "red",
  });
  doc.promo = {
    schemaVersion: 1,
    activeVariantId: variant.id,
    variants: [variant],
    layout: { groups: [], lockedIds: [], roles: { hero: "hero" } },
  };
  const target = makeTarget(doc, variant, "concept");
  doc.generation_requests = [
    {
      request_id: "r",
      frame: doc.frame,
      project_id: "p",
      prompt: "summer",
      status: "pending",
      image_ids: [],
      created_at: "",
      promoTarget: target,
    },
  ];
  const result = {
    id: "out",
    file_path: "/out.png",
    width: 40,
    height: 30,
  } as GeneratedImage;
  return { doc, variant, target, result };
}

describe("localized promo generation", () => {
  it("round-trips the promotion through ordinary canvas normalization", () => {
    const { doc } = fixture();
    expect(sanitizeCanvasDocumentContent(doc).promo).toEqual(doc.promo);
    expect(createCanvasDocumentContent(doc).promo).toEqual(doc.promo);
  });
  it("recovers a late result as a candidate once, without inserting a canvas layer", () => {
    const { doc, target, result } = fixture();
    const next = completeCanvasGeneration(
      doc,
      "r",
      "g",
      [result, result],
      true,
    );
    expect(next.layers).toBe(doc.layers);
    expect(next.generation_requests?.[0].promoCandidates).toHaveLength(1);
    expect(completeCanvasGeneration(next, "r", "g", [result], true)).toBe(next);
    expect(next.promo?.variants[0].accepted).toBeUndefined();
    const accepted = adoptCandidate(
      next,
      target,
      next.generation_requests![0].promoCandidates![0].image,
    );
    expect(accepted.promo?.variants[0].accepted?.id).toBe("out");
  });
  it("accepts unrelated page changes but detects a new camera, a resized or a deleted slot", () => {
    const { doc, variant, target } = fixture();
    doc.layers[0].name = "New title";
    expect(targetStatus(doc, target)).toBe("current");
    variant.cameraRevision = "camera-2";
    expect(targetStatus(doc, target)).toBe("changed");
    variant.cameraRevision = "camera-1";
    const slot = doc.layers[0].objects[0];
    if (slot.type === "rectangle") slot.width++;
    expect(targetStatus(doc, target)).toBe("changed");
    doc.layers[0].objects = [];
    expect(targetStatus(doc, target)).toBe("missing");
    expect(adoptCandidate(doc, target, variant.source!)).toBe(doc);
  });
  it("requires a matching foreground for preservation", () => {
    const { doc, variant } = fixture();
    expect(() => makeTarget(doc, variant, "preserve")).toThrow();
    variant.foreground = { ...variant.source!, id: "f", height: 1 };
    expect(() => makeTarget(doc, variant, "preserve")).toThrow();
  });
});

import sharedFixture from "../../../shared/fixtures/promo-document.v1.json";
it("preserves the same two-view fixture that the Rust document reader loads", () => {
  const doc = sanitizeCanvasDocumentContent(
    sharedFixture as CanvasDocumentContent,
  );
  expect(doc.promo).toEqual(sharedFixture.promo);
  expect(doc.promo?.variants.map((v) => v.slotId)).toEqual(["hero", "hero"]);
});

import { readablePromo } from "./validate";
it("opens incompatible and damaged promotion files as read-only previews", () => {
  const doc = fixture().doc;
  expect(readablePromo(doc)).toBe(true);
  expect(
    readablePromo({
      ...doc,
      promo: { ...doc.promo!, layout: {} } as CanvasDocumentContent["promo"],
    }),
  ).toBe(false);
  expect(
    readablePromo({
      ...doc,
      promo: { ...doc.promo!, model: {} } as CanvasDocumentContent["promo"],
    }),
  ).toBe(false);
});
it("rejects malformed restored candidate envelopes even after their slot is gone", () => {
  const { doc } = fixture();
  const request = doc.generation_requests![0];
  const damaged = structuredClone(doc);
  delete (damaged.generation_requests![0].promoTarget as Partial<
    typeof request.promoTarget
  >)!.source;
  expect(readablePromo(damaged)).toBe(false);
  request.promoCandidates = [
    { requestId: "other", imageId: "a", image: request.promoTarget!.source },
  ];
  expect(readablePromo(doc)).toBe(false);
});

it("invalidates old model and crop inputs while allowing a title-only edit", () => {
  const { doc, variant } = fixture();
  variant.modelRevision = "model-1";
  variant.crop = { fit: "cover", x: 0.2, y: 0.5 };
  const target = makeTarget(doc, variant, "concept");
  variant.crop.x = 0.9;
  expect(targetStatus(doc, target)).toBe("changed");
  variant.crop.x = 0.2;
  expect(targetStatus(doc, target)).toBe("current");
  doc.promo!.model = { activeRevision: "model-2" } as NonNullable<
    typeof doc.promo
  >["model"];
  expect(targetStatus(doc, target)).toBe("changed");
});
it("selects the nearest supported slot aspect or pixel preset", () => {
  const { target } = fixture();
  const capabilities = {
    sizes: ["auto", "1024x1536", "1536x1024", "1024x1024"],
  } as Parameters<typeof targetGenerationSize>[0];
  expect(
    targetGenerationSize(capabilities, { ...target, width: 100, height: 160 }),
  ).toEqual({ size: "1024x1536" });
  expect(
    targetGenerationSize(
      { ...capabilities, aspectRatios: ["16:9", "1:1", "3:4"] },
      { ...target, width: 80, height: 100 },
    ),
  ).toEqual({ aspectRatio: "3:4" });
});

it("reuses a stale candidate without modifying its source version or borrowing its camera", () => {
  const { doc, variant, result } = fixture();
  const completed = completeCanvasGeneration(doc, "r", "generation", [result]);
  const candidate = completed.generation_requests![0].promoCandidates![0];
  const old = completed.promo!.variants[0];
  old.cameraRevision = "new-camera";
  const reused = reuseCandidate(
    completed,
    variant,
    candidate,
    candidate.image,
    "new-id",
    "Version 2",
  );
  expect(reused.promo!.activeVariantId).toBe("new-id");
  expect(reused.promo!.variants).toEqual([
    old,
    {
      id: "new-id",
      slotId: "hero",
      label: "Version 2",
      source: candidate.image,
    },
  ]);
  expect(reused.generation_requests).toBe(completed.generation_requests);
  completed.promo!.layout.lockedIds = ["hero"];
  expect(
    reuseCandidate(
      completed,
      variant,
      candidate,
      candidate.image,
      "new-id",
      "Version 2",
    ),
  ).toBe(completed);
});

it("submits the scene intent for a background plate and the selected facing's features for a concept", () => {
  const { doc, target } = fixture();
  const preserve = {
    ...target,
    mode: "preserve" as const,
    styleReference: target.source,
  };
  expect(promoProviderPrompt(doc, preserve, "Evening")).toContain(
    "background plate",
  );
  expect(promoProviderPrompt(doc, preserve, "Evening")).toContain(
    "second image",
  );
  expect(promoProviderPrompt(doc, target, "Evening")).toBe("Evening");
  const model = createSubject();
  model.revisions.push({
    id: "confirmed",
    name: "A",
    draft: model.draft,
    references: [],
    features: ["curved arms"],
  });
  doc.promo!.model = model;
  expect(
    promoProviderPrompt(
      doc,
      { ...target, modelRevision: "confirmed" },
      "Evening",
    ),
  ).toContain("curved arms");
  expect(
    promoProviderPrompt(doc, { ...target, modelRevision: "older" }, "Evening"),
  ).toBe("Evening");
});

it("rejects damaged render drafts and preserves a valid draft across canvas normalization", () => {
  const { doc, variant } = fixture();
  variant.productionDraft = {
    mode: "preserve",
    brief: "Dawn",
    model: "nano-banana",
    providerProfileId: "studio",
    output: "2:3",
    resolution: "1K",
    reference: variant.source,
  };
  expect(readablePromo(doc)).toBe(true);
  expect(
    sanitizeCanvasDocumentContent(doc).promo!.variants[0].productionDraft,
  ).toEqual(variant.productionDraft);
  expect(targetStatus(doc, doc.generation_requests![0].promoTarget!)).toBe(
    "current",
  );
  variant.productionDraft.reference = { ...variant.source!, width: -1 };
  expect(readablePromo(doc)).toBe(false);
});
