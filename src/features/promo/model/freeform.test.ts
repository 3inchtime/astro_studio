import { expect, it } from "vitest";
import { surfaceGeometry } from "./freeform";
import { surfaceTriangles, type Surface } from "./surfaceValidation";

it("scales an indexed triangle in local coordinates and preserves its winding", () => {
  const surface: Surface = {
    type: "triangles",
    points: [
      [-0.5, 0, 0],
      [0.5, 0, 0],
      [0, 0.5, 0],
    ],
    faces: [[0, 1, 2]],
  };
  expect(surfaceTriangles(surface)).toBe(1);
  const geometry = surfaceGeometry(surface, [4, 2, 1]);
  try {
    expect(Array.from(geometry.attributes.position.array)).toEqual([
      -2, 0, 0, 2, 0, 0, 0, 1, 0,
    ]);
    expect(geometry.attributes.normal.getZ(0)).toBe(1);
  } finally {
    geometry.dispose();
  }
  expect(() => surfaceTriangles({ ...surface, faces: [[0, 1, 3]] })).toThrow();
  expect(() => surfaceTriangles({ ...surface, faces: [[0, 0, 1]] })).toThrow();
});

it("rejects a collapsed patch and tessellates a planar control grid", () => {
  const surface: Surface = {
    type: "bezier",
    points: Array.from({ length: 16 }, (_, i) => [
      (i % 4) / 3 - 0.5,
      0,
      Math.floor(i / 4) / 3 - 0.5,
    ]),
  };
  const geometry = surfaceGeometry(surface, [1, 1, 1]);
  try {
    expect(geometry.index!.count).toBe(3 * surfaceTriangles(surface));
  } finally {
    geometry.dispose();
  }
  expect(() =>
    surfaceTriangles({
      ...surface,
      points: surface.points.map((p) => [p[0], 0, 0]),
    }),
  ).toThrow();
});
