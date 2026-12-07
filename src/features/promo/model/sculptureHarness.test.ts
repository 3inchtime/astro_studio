import { expect, it, vi } from "vitest";
import { runSculptureHarness } from "./sculptureHarness";
import type { SculptureView } from "./sculptureSurface";

function sphere(azimuth: number, elevation: number): SculptureView {
  const size = 64,
    solid = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      solid[y * size + x] = Number(
        Math.hypot(x + 0.5 - 32, y + 0.5 - 32) <= 20,
      );
    }
  return {
    azimuth,
    elevation,
    mask: { width: size, height: size, solid, bounds: [12, 12, 40, 40] },
  };
}
const views = [
  [0, 0],
  [90, 0],
  [150, 25],
  [-75, 60],
].map(([a, e]) => sphere(a, e));
const frame = { height: 1.6, target: [0, 0.5, 0] as [number, number, number] };
it("scores actual reconstructions against each registered view and retains the highest supported fit", async () => {
  const report = await runSculptureHarness(views, frame);
  expect(report.steps.length).toBeGreaterThan(1);
  expect(
    report.steps.every(
      (step) =>
        step.fit > 0.85 &&
        step.fit <= 1 &&
        step.perView.length === views.length,
    ),
  ).toBe(true);
  expect(report.part.hull?.resolution).toEqual(
    report.steps.filter((step) => step.accepted).at(-1)?.resolution,
  );
});
it("honors cancellation before reconstruction", async () => {
  const controller = new AbortController();
  controller.abort();
  const progress = vi.fn();
  await expect(
    runSculptureHarness(views, frame, {
      onProgress: progress,
      signal: controller.signal,
    }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(progress).not.toHaveBeenCalled();
});
it("keeps the earlier accepted mesh when a reviewer detects visual damage", async () => {
  const judge = vi.fn(async () => ({
    verdict: "worse" as const,
    reason: "Fine detail was lost.",
  }));
  const { steps, part } = await runSculptureHarness(views, frame, { judge });
  expect(judge).toHaveBeenCalledOnce();
  expect(steps.at(-1)).toMatchObject({ accepted: false, reviewer: "vision" });
  expect(part.hull?.resolution).toBe(
    steps.filter((step) => step.accepted).at(-1)?.resolution,
  );
});
