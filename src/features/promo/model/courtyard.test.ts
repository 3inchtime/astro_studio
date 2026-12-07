import { expect, it } from "vitest";
import { applyPartChange } from "./partChange";
import { templateParts } from "./templates";
import { buildGeometry, disposeObject } from "./buildScene";
import { Mesh } from "three";

it("adds an occupied floor without moving the base or changing storey height", () => {
  const [base] = templateParts("applePark");
  const taller = applyPartChange(base, { field: "floorCount", value: 5 });
  expect(taller.dimensions).toEqual([467000, 22500, 467000]);
  expect(taller.position[1] - taller.dimensions[1] / 2).toBe(0);
  expect(base.courtyard!.floors).toBe(4);
  const shape = buildGeometry([taller]);
  const walls = shape.getObjectByName("Curtain walls") as Mesh;
  expect(walls.geometry.attributes.position.count).toBe(192 * 2 * 6 * 5);
  disposeObject(shape);
});
it("keeps wing depth through circular and rectangular plan changes and rejects a collapsed courtyard", () => {
  const [base] = templateParts("applePark");
  const wider = applyPartChange(base, { field: "outerRadius", value: 260000 });
  const rect = applyPartChange(wider, {
    field: "rectangularPlan",
    value: 520000,
    depth: 320000,
  });
  expect(rect.courtyard).toEqual({
    plan: "rectangle",
    floors: 4,
    wingDepth: 55000,
  });
  expect(rect.dimensions).toEqual([520000, 18000, 320000]);
  expect(() =>
    applyPartChange(rect, { field: "outerRadius", value: 260000 }),
  ).toThrow();
  expect(() =>
    applyPartChange(wider, {
      field: "rectangularPlan",
      value: 520000,
      depth: 80000,
    }),
  ).toThrow();
  expect(() =>
    applyPartChange(base, { field: "floorCount", value: 4.5 }),
  ).toThrow();
});
