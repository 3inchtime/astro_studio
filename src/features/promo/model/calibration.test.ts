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
