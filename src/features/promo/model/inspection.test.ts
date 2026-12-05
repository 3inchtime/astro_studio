import { Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { proposePromo, savePromoImage } from "../commands";
import { createReference, createSubject, type Direction } from "./types";
import {
  inspectionCamera,
  inspectionViews,
  inspectModelViews,
} from "./inspection";

vi.mock("../../../lib/desktop", () => ({ hasTauriRuntime: () => true }));
vi.mock("./ReferenceImage", () => ({
  referenceCanvas: async (v: { id: string }) => ({
    width: 200,
    height: 100,
    toDataURL: () => "original-" + v.id,
  }),
}));
vi.mock("../commands", () => ({
  proposePromo: vi.fn(),
  savePromoImage: vi.fn(async (_: string, path: string) => ({ path })),
}));

function sample() {
  const subject = createSubject();
  subject.draft.unit = "mm";
  subject.features = ["Open slot above the hinge"];
  subject.references = (["front", "rear", "right", "top"] as Direction[]).map(
    (direction) => {
      const view = createReference(
        direction,
        { assetId: direction, path: direction },
        200,
        100,
      );
      view.origin = [60, 70];
      view.originMarked = true;
      view.ruler = { a: [0, 0], b: [20, 0], length: 100 };
      return view;
    },
  );
  return subject;
}

it("captures three complementary calibrated planes using the marked origin and draft units", () => {
  const subject = sample();
  expect(inspectionViews(subject).map((v) => v.direction)).toEqual([
    "front",
    "right",
    "top",
  ]);
  const front = subject.references[0],
    camera = inspectionCamera(subject.draft, front);
  const atOrigin = new Vector3(0, 0, 0).project(camera);
  expect((atOrigin.x + 1) * 100).toBeCloseTo(60);
  expect((1 - atOrigin.y) * 50).toBeCloseTo(70);
  expect(camera.right - camera.left).toBe(1000);
  subject.draft.unit = "relative";
  expect(inspectionViews(subject)).toEqual([]);
  front.modelUnitsPerPixel = 0.02;
  expect(
    inspectionCamera(subject.draft, front).right -
      inspectionCamera(subject.draft, front).left,
  ).toBe(4);
  front.directionConfirmed = false;
  expect(inspectionViews(subject)).toEqual([]);
});

it("sends original and matching mesh pixels interleaved and returns prioritized part-scoped observations", async () => {
  const subject = sample(),
    views = inspectionViews(subject);
  const finding = {
    partId: subject.draft.parts[0].id,
    viewId: views[0].id,
    category: "detail",
    certainty: "observed",
    priority: "high",
    reason: "The center slot is filled.",
  };
  const lower = {
    ...finding,
    priority: "low",
    category: "material",
    certainty: "uncertain",
    reason: "The darker coating may be a shadow.",
  };
  vi.mocked(proposePromo).mockResolvedValueOnce({ findings: [lower, finding] });
  expect(
    await inspectModelViews("doc", subject, views, (v) => "render-" + v.id),
  ).toEqual([finding, lower]);
  expect(proposePromo).toHaveBeenLastCalledWith(
    "model",
    expect.any(String),
    expect.objectContaining({
      task: "inspect_model_views",
      features: subject.features,
      views: views.map((v, i) =>
        expect.objectContaining({
          id: v.id,
          originalImage: i * 2 + 1,
          renderImage: i * 2 + 2,
          origin: v.origin,
        }),
      ),
    }),
    views.flatMap((v) => ["original-" + v.id, "render-" + v.id]),
  );
  expect(savePromoImage).toHaveBeenCalledTimes(6);
});

it("accepts an empty report and rejects hallucinated targets or invalid classifications", async () => {
  const subject = sample(),
    views = inspectionViews(subject),
    run = () => inspectModelViews("doc", subject, views, () => "render");
  vi.mocked(proposePromo).mockResolvedValueOnce({ findings: [] });
  await expect(run()).resolves.toEqual([]);
  const valid = {
    partId: subject.draft.parts[0].id,
    viewId: views[0].id,
    category: "detail",
    certainty: "observed",
    priority: "high",
    reason: "Clear gap.",
  };
  for (const bad of [
    { viewId: "old" },
    { partId: "alien" },
    { category: "other" },
    { reason: " " },
    { priority: 0 },
    { certainty: "certain" },
  ]) {
    vi.mocked(proposePromo).mockResolvedValueOnce({
      findings: [{ ...valid, ...bad }],
    });
    await expect(run()).rejects.toThrow("invalidPart");
  }
});

it("sends only the selected finding and its registered image pair to the next local proposal", async () => {
  const { proposeReviewCorrection } = await import("./reviewProposal");
  const subject = sample(),
    part = subject.draft.parts[0],
    view = subject.references[0];
  const finding = {
    partId: part.id,
    viewId: view.id,
    priority: "high",
    certainty: "observed",
    category: "shape",
    reason: "Inspect the width.",
  } as const;
  vi.mocked(proposePromo).mockResolvedValueOnce({
    partId: part.id,
    viewId: view.id,
    reason: "Widen the panel.",
    change: { field: "dimensions", axis: 0, value: 2 },
  });
  await proposeReviewCorrection(
    "doc",
    subject.draft,
    part,
    view,
    "current-render",
    finding,
  );
  expect(proposePromo).toHaveBeenLastCalledWith(
    "model",
    expect.stringContaining("selected inspection finding"),
    expect.objectContaining({ finding, task: "review_selected_part" }),
    ["original-" + view.id, "current-render"],
  );
  await expect(
    proposeReviewCorrection(
      "doc",
      subject.draft,
      part,
      subject.references[1],
      "other",
      finding,
    ),
  ).rejects.toThrow("invalidPart");
});
