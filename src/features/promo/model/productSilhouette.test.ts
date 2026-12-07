import { expect, it } from "vitest";
import { silhouetteMask } from "./silhouette";

function ringRaster() {
  const width = 48,
    height = 48,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const radius = Math.hypot(x - 24, y - 24);
      const tone = radius < 18 && radius > 12 ? 200 : 226 + ((x + y) % 3);
      data.set([tone, tone, tone, 255], 4 * (x + width * y));
    }
  return { width, height, data };
}
it("retains a pale opaque product and its enclosed air gap against studio paper", () => {
  const mask = silhouetteMask(ringRaster(), "photo");
  expect(mask.solid[24 + 24 * 48]).toBe(0);
  expect(mask.solid[9 + 24 * 48]).toBe(1);
  expect(mask.bounds).toEqual([7, 7, 35, 35]);
});
it("continues to fill the inside of ink outlines on technical drawings", () => {
  const raster = ringRaster();
  for (let i = 0; i < raster.data.length; i += 4)
    if (raster.data[i] === 200) raster.data.fill(20, i, i + 3);
  expect(silhouetteMask(raster).solid[24 + 24 * 48]).toBe(1);
  expect(silhouetteMask(raster, "photo").solid[24 + 24 * 48]).toBe(0);
});
