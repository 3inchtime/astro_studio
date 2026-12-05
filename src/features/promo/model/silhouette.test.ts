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
