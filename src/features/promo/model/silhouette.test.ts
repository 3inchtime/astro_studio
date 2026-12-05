import { it, expect } from "vitest";
import {
  silhouetteMask,
  makeHull,
  hullFilled,
  hullGeometry,
} from "./silhouette";
import { createReference } from "./types";
const view = (direction: "front" | "right") =>
  createReference(direction, { assetId: direction, path: direction }, 32, 32);
function pixels(test: (x: number, y: number) => boolean) {
  const d = new Uint8ClampedArray(32 * 32 * 4);
  d.fill(255);
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++)
      if (test(x, y)) d.fill(0, (x + y * 32) * 4, (x + y * 32) * 4 + 3);
  return { width: 32, height: 32, data: d };
}
it("reconstructs the visual hull from distinct orthographic silhouettes offline", () => {
  const front = silhouetteMask(
    pixels(
      (x, y) => x >= 4 && x < 28 && y >= 4 && y < 28 && (y < 11 || x < 11),
    ),
  );
  const side = silhouetteMask(
    pixels((x, y) => x >= 8 && x < 24 && y >= 4 && y < 28),
  );
  const { part, unit } = makeHull(
    [
      { view: view("front"), mask: front },
      { view: view("right"), mask: side },
    ],
    "subject",
  );
  expect(unit).toBe("relative");
  expect(part.dimensions[2] / part.dimensions[0]).toBeCloseTo(16 / 24, 2);
  expect(hullFilled(part.hull!, 2, 2, 2)).toBe(true);
  expect(hullFilled(part.hull!, 20, 2, 12)).toBe(false);
  expect(hullFilled(part.hull!, 20, 20, 12)).toBe(true);
  const geometry = hullGeometry(part.hull!);
  expect(geometry.getAttribute("position").count).toBeGreaterThan(6);
  geometry.dispose();
});
it("fills outlines and rejects a blank reference", () => {
  const mask = silhouetteMask(
    pixels(
      (x, y) =>
        x >= 4 &&
        x <= 27 &&
        y >= 4 &&
        y <= 27 &&
        (x === 4 || y === 4 || x === 27 || y === 27),
    ),
  );
  expect(mask.solid[16 * 32 + 16]).toBe(1);
  expect(() => silhouetteMask(pixels(() => false))).toThrow();
});
it("keeps conflicting calibrated sources selectable by axis and propagates the selected scale", () => {
  const front = view("front"),
    side = view("right");
  front.ruler = { a: [0, 0], b: [10, 0], length: 10 };
  side.ruler = { a: [0, 0], b: [10, 0], length: 20 };
  const rear = { ...view("front"), direction: "rear" as const };
  const mask = silhouetteMask(
    pixels((x, y) => x >= 8 && x < 24 && y >= 4 && y < 28),
  );
  const inputs = [front, side, rear].map((view) => ({ view, mask }));
  const result = makeHull(inputs, "case", { y: side.id });
  expect(result.conflicts).toEqual([
    {
      axis: "y",
      readings: [
        { viewId: front.id, value: 24 },
        { viewId: side.id, value: 48 },
      ],
    },
  ]);
  expect(result.part.dimensions).toEqual([16, 48, 32]);
  expect(result.part.axisEvidence?.y?.viewId).toBe(side.id);
  expect(result.viewScales[rear.id]).toBe(2);
});
it("carves the actual common volume when scaled drawings are registered at an explicit origin", () => {
  const left = {
    ...view("front"),
    origin: [16, 32] as const,
    originMarked: true,
    ruler: { a: [0, 0], b: [10, 0], length: 10 } as const,
  };
  const shifted = { ...left, id: "shifted" };
  const rectangle = (x0: number) =>
    silhouetteMask(
      pixels((x, y) => x >= x0 && x < x0 + 16 && y >= 4 && y < 28),
    );
  const { part } = makeHull(
    [
      { view: left, mask: rectangle(4) },
      { view: shifted, mask: rectangle(10) },
    ],
    "overlap",
  );
  expect(hullFilled(part.hull!, 1, 13, 12)).toBe(false);
  expect(hullFilled(part.hull!, 16, 13, 12)).toBe(true);
});
