import { expect, it } from "vitest";
import { Box3, Vector3 } from "three";
import {
  createCameraRecipe,
  restoreCamera,
  calibratedCamera,
} from "./cameraRecipe";
import { createReference } from "./types";
it("restores exact lens and pose for off-axis perspective", () => {
  const recipe = createCameraRecipe(
    new Box3(new Vector3(-3, 0, -2), new Vector3(3, 4, 2)),
    640,
    480,
  );
  recipe.cameraTarget = [1, 3, -1];
  const first = restoreCamera(recipe),
    second = restoreCamera(JSON.parse(JSON.stringify(recipe)));
  expect(first.projectionMatrix.elements).toEqual(
    second.projectionMatrix.elements,
  );
  expect(first.matrixWorld.elements).toEqual(second.matrixWorld.elements);
});
it("reprojects top, front and right calibration anchors within one pixel", () => {
  const ref = {
    ...createReference("front", { assetId: "r", path: "r" }, 900, 600),
    origin: [100, 500] as [number, number],
    ruler: { a: [0, 0], b: [300, 0], length: 600 } as const,
  };
  for (const [direction, world] of [
    ["front", [600, 400, 0]],
    ["right", [0, 400, -600]],
    ["top", [600, 0, -400]],
  ] as const) {
    const camera = calibratedCamera({ ...ref, direction }, 2);
    const ndc = new Vector3(...world).project(camera);
    expect((ndc.x + 1) * 450).toBeCloseTo(400);
    expect((1 - ndc.y) * 300).toBeCloseTo(300);
  }
});
