import { describe, expect, it, vi } from "vitest";
import { createPart, createReference, createSubject } from "./types";
import * as modeling from "./proposal";
import { proposePromo, savePromoImage } from "../commands";
import { proposeReviewCorrection } from "./reviewProposal";

vi.mock("../../../lib/desktop", () => ({ hasTauriRuntime: () => true }));
vi.mock("./ReferenceImage", () => ({
  referenceCanvas: async (v: { id: string }) => ({
    toDataURL: () => "reference:" + v.id,
  }),
}));
vi.mock("../commands", () => ({
  proposePromo: vi.fn(),
  savePromoImage: vi.fn(async (_doc: string, png: string) => ({
    path: "asset:" + png,
  })),
}));

function chairViews() {
  const subject = createSubject();
  subject.references = (["front", "right", "top"] as const).map((direction) =>
    createReference(
      direction,
      { assetId: direction, path: "/original-" + direction },
      640,
      800,
    ),
  );
  subject.references[0].ruler = { a: [15, 30], b: [315, 30], length: 600 };
  return subject;
}

describe("reference-based part proposals", () => {
  it("defaults to a fresh start only for an unedited initial model", () => {
    const subject = chairViews();
    expect(modeling.startsWithPlaceholder(subject, "Box")).toBe(true);
    subject.draft.parts[0].dimensions[0] = 2;
    expect(modeling.startsWithPlaceholder(subject, "Box")).toBe(false);
  });

  it("passes three original views in labeled order and requests a fresh millimetre draft", async () => {
    const subject = chairViews();
    const seat = createPart("box", "seat");
    vi.mocked(proposePromo).mockResolvedValueOnce({ parts: [seat] });
    const parts = await modeling.proposeParts(
      subject,
      "doc",
      "Bent-tube chair",
      true,
    );
    expect(proposePromo).toHaveBeenLastCalledWith(
      "model",
      "Bent-tube chair",
      expect.objectContaining({
        unit: "mm",
        existingParts: [],
        views: expect.arrayContaining([
          expect.objectContaining({ direction: "top" }),
        ]),
      }),
      subject.references.map((r) => "asset:reference:" + r.id),
    );
    const fresh = modeling.acceptProposedParts(subject, parts, true);
    expect(fresh.unit).toBe("mm");
    expect(fresh.parts).toEqual([seat]);
    expect(subject.draft.unit).toBe("relative");
  });

  it("merges within the existing draft unit and preserves individually measured dimensions", () => {
    const subject = chairViews(),
      old = subject.draft.parts[0];
    old.axisEvidence = {
      x: { kind: "observed", viewId: subject.references[0].id },
    };
    old.parameterEvidence.dimensions = old.axisEvidence.x;
    const next = {
      ...old,
      dimensions: [22, 33, 44] as [number, number, number],
      axisEvidence: {},
    };
    const draft = modeling.acceptProposedParts(subject, [next], false);
    expect(draft.unit).toBe("relative");
    expect(draft.parts[0].dimensions).toEqual([1, 33, 44]);
    expect(draft.parts[0].axisEvidence).toEqual(old.axisEvidence);
  });
  it("keeps manually fixed tube data when a new full proposal changes primitive", () => {
    const subject = chairViews(),
      rail = createPart("tube", "rail");
    rail.parameterEvidence.diameter = { kind: "user" };
    subject.draft.parts = [rail];
    const box = { ...createPart("box", "rail"), id: rail.id };
    expect(() => modeling.acceptProposedParts(subject, [box], false)).toThrow(
      "fixedParameter",
    );
  });
});

describe("paired image review", () => {
  it("sends the oriented original then the render, binding the change to the selected view and part", async () => {
    const subject = chairViews(),
      part = subject.draft.parts[0],
      view = subject.references[0];
    const change = { field: "dimensions", axis: 0, value: 480 };
    vi.mocked(proposePromo).mockResolvedValueOnce({
      partId: part.id,
      viewId: view.id,
      change,
      reason: "Rails are too close together",
    });
    await expect(
      proposeReviewCorrection("doc", subject.draft, part, view, "render"),
    ).resolves.toEqual({ change, reason: "Rails are too close together" });
    expect(savePromoImage).toHaveBeenCalledWith("doc", "render");
    expect(proposePromo).toHaveBeenLastCalledWith(
      "model",
      expect.any(String),
      expect.objectContaining({
        task: "review_selected_part",
        view: expect.objectContaining({ id: view.id }),
        selected: expect.objectContaining({ id: part.id }),
      }),
      ["asset:reference:" + view.id, "asset:render"],
    );
  });
  it("rejects a different target, an unsupported operation, or a change to a measured axis", async () => {
    const subject = chairViews(),
      view = subject.references[0],
      part = subject.draft.parts[0];
    part.axisEvidence = { x: { kind: "observed", viewId: view.id } };
    const base = {
      partId: part.id,
      viewId: view.id,
      reason: "Compare the side rail",
      change: { field: "dimensions", axis: 0, value: 400 },
    };
    for (const reply of [
      { ...base, partId: "wrong" },
      { ...base, viewId: "wrong" },
      { ...base, change: { field: "kind", value: 1 } },
      base,
    ]) {
      vi.mocked(proposePromo).mockResolvedValueOnce(reply);
      await expect(
        proposeReviewCorrection("doc", subject.draft, part, view, "render"),
      ).rejects.toThrow();
    }
  });
});

it("imports single parts without dormant repeat offsets, while repeated parts require explicit spacing", async () => {
  const view = chairViews(),
    part = createPart("box", "Seat");
  const single: Partial<typeof part> = { ...part };
  delete single.step;
  delete single.profile;
  delete single.repeat;
  vi.mocked(proposePromo).mockResolvedValueOnce({ parts: [single] });
  const [proposed] = await modeling.proposeParts(view, "doc", "chair", true);
  expect(proposed).toMatchObject({ step: [0, 0, 0], profile: [], repeat: 1 });
  vi.mocked(proposePromo).mockResolvedValueOnce({
    parts: [{ ...single, repeat: 2 }],
  });
  await expect(
    modeling.proposeParts(view, "doc", "chair", true),
  ).rejects.toThrow();
});

it("keeps valid geometry while downgrading unverified provenance from the provider", async () => {
  const view = chairViews(),
    part = createPart("box", "Round frame");
  const observed = {
    kind: "observed",
    viewId: view.references[0].id,
    point: [10, 10],
  };
  vi.mocked(proposePromo).mockResolvedValueOnce({
    parts: [
      {
        ...part,
        evidence: { kind: "observed", viewId: "invented" },
        parameterEvidence: {
          dimensions: "estimated",
          position: observed,
          rotation: { kind: "user" },
        },
        axisEvidence: { x: { kind: "measured" } },
      },
    ],
  });
  const [result] = await modeling.proposeParts(view, "doc", "chair", true);
  expect(result.evidence).toEqual({ kind: "inferred" });
  expect(result.parameterEvidence).toEqual({
    dimensions: { kind: "inferred" },
    position: { ...observed, source: "ai" },
    rotation: { kind: "inferred" },
  });
  expect(result.axisEvidence?.x).toEqual({ kind: "inferred" });
});

it("allows review of a width inferred visually by the model and preserves a user's measured axis", async () => {
  const s = chairViews(),
    part = createPart("tube", "Armrest");
  const evidence = {
    kind: "observed" as const,
    viewId: s.references[0].id,
    point: [20, 30] as const,
  };
  vi.mocked(proposePromo).mockResolvedValueOnce({
    parts: [
      {
        ...part,
        axisEvidence: { x: evidence },
        parameterEvidence: { position: evidence },
      },
    ],
  });
  const [initial] = await modeling.proposeParts(s, "doc", "chair", true);
  const { fixedDimension, fixedEvidence } = await import("./types");
  expect(initial.axisEvidence?.x).toMatchObject({
    kind: "observed",
    viewId: s.references[0].id,
    source: "ai",
  });
  expect(fixedDimension(initial, 0)).toBe(false);
  expect(fixedEvidence(initial.parameterEvidence.position)).toBe(false);
  expect(fixedDimension({ ...initial, axisEvidence: { x: evidence } }, 0)).toBe(
    true,
  );
});

it("accepts a provider's numeric axis encoded as a single digit for local preview", async () => {
  const s = chairViews(),
    part = s.draft.parts[0],
    view = s.references[0];
  vi.mocked(proposePromo).mockResolvedValueOnce({
    partId: part.id,
    viewId: view.id,
    reason: "Low upper rail",
    change: { field: "dimensions", axis: "1", value: 240 },
  });
  const result = await proposeReviewCorrection(
    "doc",
    s.draft,
    part,
    view,
    "render",
  );
  expect(result.change).toEqual({ field: "dimensions", axis: 1, value: 240 });
});
