import { describe, expect, it } from "vitest";
import {
  calibrate,
  imageToWorld,
  scaleConflicts,
  orientedSize,
} from "./calibration";
import { createReference } from "./types";
describe("calibrated reference views", () => {
  const ref = createReference("front", { assetId: "r", path: "r" }, 900, 600);
  const scaled = {
    ...ref,
    origin: [100, 500] as [number, number],
    ruler: { a: [100, 450], b: [400, 450], length: 600 } as const,
  };
  it("uses the displayed view's independent scale and the user's origin", () => {
    expect(calibrate(scaled)).toBe(2);
    expect(imageToWorld(scaled, [400, 300])).toEqual([600, 400, 0]);
    expect(imageToWorld({ ...scaled, direction: "right" }, [400, 300])).toEqual(
      [0, 400, -600],
    );
  });
  it("handles rotation, sketch and invalid rulers", () => {
    expect(orientedSize({ ...ref, quarterTurns: 1 })).toEqual([600, 900]);
    expect(calibrate({ ...scaled, projection: "sketch" })).toBeNull();
    expect(
      calibrate({ ...scaled, ruler: { a: [0, 0], b: [0, 0], length: 600 } }),
    ).toBeNull();
    expect(scaleConflicts(600, 680)).toBe(true);
  });
});
import { fitPartToDrawing, cropFromPoints } from "./calibration";
import { createSubject } from "./types";
it("sets the observed front width and height while preserving inferred depth", () => {
  const subject = createSubject(),
    p = subject.draft.parts[0];
  const ref = {
    ...createReference("front", { assetId: "k", path: "r" }, 900, 600),
    origin: [450, 600] as const,
    ruler: { a: [0, 0], b: [300, 0], length: 600 } as const,
  };
  const draft = fitPartToDrawing(
    subject.draft,
    p.id,
    ref,
    [300, 300],
    [600, 600],
  );
  expect(draft.unit).toBe("mm");
  expect(draft.parts[0].dimensions).toEqual([600, 600, 600]);
  expect(draft.parts[0].position).toEqual([0, 300, 0]);
  expect(draft.parts[0].parameterEvidence.dimensions?.viewId).toBe(ref.id);
});
it("maps cropped rotated/reversed screen coordinates back to the source image", () => {
  const ref = {
    ...createReference("front", { assetId: "k", path: "r" }, 200, 100),
    quarterTurns: 1,
    mirrored: true,
  };
  expect(cropFromPoints(ref, [0, 0], [20, 80])).toEqual([0, 0, 80, 20]);
});
import { missingOrthographicView } from "./calibration";
it("requests an independent projection when sketches or opposite views leave depth unknown", () => {
  const ref = createReference("front", { assetId: "x", path: "x" }, 60, 80);
  expect(missingOrthographicView([])).toBeUndefined();
  expect(missingOrthographicView([{ ...ref, projection: "sketch" }])).toBe(
    "right",
  );
  expect(
    missingOrthographicView([
      { ...ref, projection: "sketch" },
      { ...ref, direction: "right" },
    ]),
  ).toBe("front");
  expect(missingOrthographicView([ref, { ...ref, direction: "rear" }])).toBe(
    "right",
  );
  expect(
    missingOrthographicView([
      { ...ref, direction: "top" },
      { ...ref, direction: "plan" },
    ]),
  ).toBe("front");
  expect(
    missingOrthographicView([ref, { ...ref, direction: "right" }]),
  ).toBeUndefined();
});
it("uses a scale transferred from another view to measure a new part", () => {
  const draft = createSubject().draft;
  draft.unit = "mm";
  const ref = {
    ...createReference("right", { assetId: "k", path: "r" }, 100, 90),
    modelUnitsPerPixel: 2,
  };
  const fitted = fitPartToDrawing(
    draft,
    draft.parts[0].id,
    ref,
    [20, 30],
    [35, 55],
  );
  expect(fitted.parts[0].dimensions).toEqual([1, 50, 30]);
});
import { fitDimensionConflicts, chooseFitDimensions } from "./calibration";
it("retains a prior axis and its position/evidence while adopting new axes from the side drawing", () => {
  const subject = createSubject(),
    draft = subject.draft,
    first = draft.parts[0];
  draft.unit = "mm";
  first.dimensions = [40, 80, 20];
  first.position = [0, 40, 0];
  first.axisEvidence = { y: { kind: "observed", viewId: "old" } };
  const view = {
    ...createReference("right", { assetId: "k", path: "r" }, 64, 100),
    ruler: { a: [0, 0], b: [20, 0], length: 40 } as const,
  };
  const proposed = fitPartToDrawing(draft, first.id, view, [0, 50], [40, 100]);
  expect(fitDimensionConflicts(draft, proposed, first.id)).toEqual(["y"]);
  const accepted = chooseFitDimensions(proposed, first, ["y"]);
  expect(accepted.parts[0].dimensions).toEqual([40, 80, 80]);
  expect(accepted.parts[0].position[1]).toBe(40);
  expect(accepted.parts[0].axisEvidence?.y?.viewId).toBe("old");
  expect(accepted.parts[0].axisEvidence?.z?.viewId).toBe(view.id);
  expect(proposed.parts[0].dimensions[1]).toBe(100);
});
