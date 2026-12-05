import { expect, it } from "vitest";
import { Raycaster, Vector3 } from "three";
import { buildGeometry, disposeObject } from "./buildScene";
import {
  createPart,
  validateParts,
  confirmDraft,
  createSubject,
} from "./types";
import { exportModelBytes } from "./exportModel";
import { parseModelGlb } from "./modelAssets";

function panel() {
  const part = createPart("extrude", "Seat");
  part.profile = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  part.holes = [[0.5, 0.5, 0.15, 0.2]];
  part.dimensions = [100, 80, 4];
  part.position = [0, 0, 0];
  return part;
}
it("cuts holes through the real mesh and exported GLB", async () => {
  const subject = createSubject();
  subject.draft.parts = [panel()];
  subject.draft.grounded = false;
  const native = buildGeometry(subject.draft.parts);
  const model = await parseModelGlb(
    await exportModelBytes(confirmDraft(subject).revisions[0]),
  );
  for (const object of [native, model]) {
    object.updateMatrixWorld(true);
    const ray = (x: number) =>
      new Raycaster(
        new Vector3(x, 0, 10),
        new Vector3(0, 0, -1),
      ).intersectObject(object, true);
    expect(ray(0)).toHaveLength(0);
    expect(ray(30).length).toBeGreaterThan(0);
    disposeObject(object);
  }
});
it("rejects overlapping holes, holes cutting the edge and unrelated part kinds", () => {
  const part = panel();
  for (const holes of [
    [[0.2, 0.5, 0.3, 0.1]],
    [
      [0.4, 0.5, 0.2, 0.1],
      [0.5, 0.5, 0.1, 0.1],
    ],
    [[0.5, 0.5, 0, 0.1]],
  ]) {
    expect(() => validateParts([{ ...part, holes } as typeof part])).toThrow();
  }
  expect(() => validateParts([{ ...part, kind: "box" }])).toThrow();
});
