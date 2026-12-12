import { describe, expect, it } from "vitest";
import type { CanvasRect } from "./bounds";
import {
  applyFramePreset,
  clampZoom,
  fitViewportToCanvasRect,
  frameToScreenRect,
  isSecondaryButtonPan,
  panViewportFromPointerDelta,
  resizeFrameByAspect,
  screenPointToCanvasPoint,
  zoomViewportAtScreenPoint,
} from "./frame";

describe("canvas frame helpers", () => {
  it.each(["1:8", "8:1", "1:1", "21:9"])("fits %s within native export limits while keeping the center", aspect => {
    const original = { x: -4000, y: -600, width: 8192, height: 1200, aspect: "free" };
    const next = applyFramePreset(original, aspect);
    const [w, h] = aspect.split(":").map(Number);
    expect(next.width / next.height).toBeCloseTo(w / h, 10);
    expect(Math.max(next.width, next.height)).toBeLessThanOrEqual(8192);
    expect(Math.round(next.width) * Math.round(next.height)).toBeLessThanOrEqual(16_777_216);
    expect(next.x + next.width / 2).toBeCloseTo(96);
    expect(next.y + next.height / 2).toBeCloseTo(0);
    expect(applyFramePreset(next, "custom")).toEqual({ ...next, aspect: "free" });
  });

  it("projects frame coordinates into screen space", () => {
    expect(
      frameToScreenRect(
        { x: 20, y: 30, width: 100, height: 80, aspect: "5:4" },
        { x: 10, y: 5, scale: 2 },
      ),
    ).toEqual({
      x: 50,
      y: 65,
      width: 200,
      height: 160,
      __space: "screen",
    });
  });

  it("maps screen coordinates back into canvas space", () => {
    expect(screenPointToCanvasPoint({ x: 70, y: 85 }, { x: 10, y: 5, scale: 2 })).toEqual({
      x: 30,
      y: 40,
    });
  });

  it("clamps zoom to supported bounds", () => {
    expect(clampZoom(10)).toBe(4);
    expect(clampZoom(0.01)).toBe(0.2);
  });

  it("resizes frame height to the requested aspect ratio", () => {
    expect(
      resizeFrameByAspect(
        { x: 0, y: 0, width: 1200, height: 400, aspect: "3:1" },
        "16:9",
      ),
    ).toMatchObject({
      width: 1200,
      height: 675,
      aspect: "16:9",
    });
  });

  it("pans viewport from the original pointer anchor without compounding delta", () => {
    expect(
      panViewportFromPointerDelta(
        { x: 100, y: 80, scale: 1.5 },
        { x: 20, y: 30 },
        { x: 65, y: 10 },
      ),
    ).toEqual({
      x: 145,
      y: 60,
      scale: 1.5,
    });
  });

  it("treats middle and secondary mouse buttons as temporary canvas pan", () => {
    expect(isSecondaryButtonPan(2)).toBe(true);
    expect(isSecondaryButtonPan(0)).toBe(false);
    expect(isSecondaryButtonPan(1)).toBe(true);
  });

  it("zooms viewport around the current pointer position", () => {
    expect(
      zoomViewportAtScreenPoint(
        { x: 100, y: 80, scale: 1 },
        { x: 300, y: 280 },
        2,
      ),
    ).toEqual({
      x: -100,
      y: -120,
      scale: 2,
    });
  });

  it("fits a canvas rect into a stage with padding", () => {
    expect(
      fitViewportToCanvasRect(
        { x: 0, y: 0, width: 1024, height: 512 },
        { width: 600, height: 400 },
        40,
      ),
    ).toEqual({
      x: 40,
      y: 70,
      scale: 0.5078125,
    });
  });

  it("fits large artwork into the space left by open docks", () => {
    const rect = { x: 0, y: 0, width: 2048, height: 4096 };
    const viewport = fitViewportToCanvasRect(rect, { width: 320, height: 480 }, 32);
    expect(rect.height * viewport.scale).toBeLessThanOrEqual(416);
    expect(rect.width * viewport.scale).toBeLessThanOrEqual(256);
  });

  it("keeps fit camera scale within zoom limits", () => {
    expect(
      fitViewportToCanvasRect(
        { x: 0, y: 0, width: 10, height: 10 },
        { width: 1000, height: 1000 },
        40,
      ).scale,
    ).toBe(4);
  });

  it("fits a canvas-space rect with a nonzero origin", () => {
    const rect: CanvasRect = { x: 100, y: 50, width: 200, height: 100 };
    expect(fitViewportToCanvasRect(rect, { width: 600, height: 400 }, 40)).toEqual({
      x: -220,
      y: -60,
      scale: 2.6,
    });
  });
});

describe("fixed frame aspect changes", () => {
  const frame = {x: -19.5, y: -10, width: 300, height: 100, aspect: "3:1"};
  it("preserves the center and accepts padded decimal components", () => {
    expect(resizeFrameByAspect(frame, " 1.25 : 2.5 ")).toMatchObject({ x: -19.5, width: 300, y: -260, height: 600 });
  });
  it.each(["", "1:2:3", "-1:-2", "0:1", "NaN:1", "1:Infinity", "0xf:3", "1e5:1"])("rejects %s without modifying the frame", ratio => {
    expect(resizeFrameByAspect(frame, ratio)).toBe(frame);
  });
  it("keeps representable sizes when intermediate division overflows", () => {
    const tiny = "0." + "0".repeat(319) + "1";
    const next = resizeFrameByAspect({...frame, width: 1e-5}, tiny + ":0.0000000001");
    expect(next.height / ((1e-5 * 1e-10) / Number(tiny))).toBeCloseTo(1, 10);
    expect(resizeFrameByAspect({...frame, width: Number(tiny)}, tiny + ":3000").height).toBe(3000);
  });
  it("preserves the original when the resulting geometry cannot be represented", () => {
    const huge = {...frame, width: Number.MAX_VALUE};
    expect(resizeFrameByAspect(huge, "1:2")).toBe(huge);
  });
});
