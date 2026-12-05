import { expect, it } from "vitest";
import { maskToAlpha } from "./composite";
it("keeps alpha masks aligned and multiplies grayscale masks by their coverage", () => {
  const alpha = new Uint8ClampedArray([0, 0, 0, 85, 255, 255, 255, 255]);
  maskToAlpha(alpha, "alpha");
  expect([...alpha]).toEqual([255, 255, 255, 85, 255, 255, 255, 255]);
  const gray = new Uint8ClampedArray([
    128, 128, 128, 128, 0, 0, 0, 255, 255, 255, 255, 255,
  ]);
  maskToAlpha(gray, "luminance");
  expect([gray[3], gray[7], gray[11]]).toEqual([64, 0, 255]);
});
import { restoreMaskAlpha } from "./composite";
it("restores a half-transparent edge without multiplying the alpha on each reopen", () => {
  const mask = new Uint8ClampedArray([45, 15, 73, 64]);
  restoreMaskAlpha(mask, new Uint8ClampedArray([45, 15, 73, 128]));
  expect(mask[3]).toBe(128);
});
