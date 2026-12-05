import { expect, it } from "vitest";
import { differenceColors, differencePixels } from "./difference";

function raster(alpha = 255) {
  const width = 9,
    height = 9;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 3; i < data.length; i += 4) data[i] = alpha;
  return { width, height, data };
}
const pixel = (x: number, y: number) => (y * 9 + x) * 4;

it.each(["cutout", "plain background"])(
  "classifies registered foreground while preserving open space in a %s",
  (kind) => {
    const original = raster(kind === "cutout" ? 0 : 255),
      model = raster(0);
    for (let x = 2; x < 7; x++)
      for (let y = 2; y < 7; y++) {
        if (x === 4 && y === 4) continue;
        original.data.set([22, 30, 37, 255], pixel(x, y));
      }
    for (let x = 3; x < 8; x++)
      for (let y = 2; y < 7; y++) model.data[pixel(x, y) + 3] = 255;
    const out = differencePixels(original, model);
    const rgb = (x: number, y: number) =>
      Array.from(out.slice(pixel(x, y), pixel(x, y) + 3));
    expect(rgb(2, 2)).toEqual(differenceColors.referenceOnly);
    expect(rgb(3, 2)).toEqual(differenceColors.sharedArea);
    expect(rgb(7, 2)).toEqual(differenceColors.modelOnly);
    expect(rgb(4, 4)).toEqual(differenceColors.modelOnly);
  },
);
it("rejects unidentifiable or mismatched images", () => {
  const original = raster(),
    model = raster(0);
  expect(() => differencePixels(original, model)).toThrow("maskUnavailable");
  for (let y = 0; y < 9; y++)
    for (let x = 0; x < 9; x++)
      if ((x + y) % 2) original.data.set([0, 0, 0, 255], pixel(x, y));
  expect(() => differencePixels(original, model)).toThrow("maskUnavailable");
  expect(() => differencePixels(original, { ...model, width: 8 })).toThrow(
    "maskUnavailable",
  );
});
