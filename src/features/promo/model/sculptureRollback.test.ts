import { beforeEach, expect, it, vi } from "vitest";
import { runSculptureHarness } from "./sculptureHarness";
import { createPart } from "./types";
import type { SculptureView } from "./sculptureSurface";
const { make, refine, render, paint, score } = vi.hoisted(() => ({
  make: vi.fn(),
  refine: vi.fn(),
  render: vi.fn(),
  paint: vi.fn(),
  score: vi.fn(),
}));
vi.mock("./sculptureSurface", () => ({ reconstructSculpture: make }));
vi.mock("./sculptureRelief", () => ({ refineSculptureRelief: refine }));
vi.mock("./sculptureAppearance", () => ({
  recoverSculptureAppearance: paint,
  scoreSculptureAppearance: score,
}));
vi.mock("./sculptureReview", () => ({ renderSculpture: render }));
const source = [{ image: {}, mask: {} }] as SculptureView[];
const frame = { height: 1, target: [0, 0, 0] as [number, number, number] };
beforeEach(() => {
  vi.resetAllMocks();
  make.mockImplementation((_, __, n) => createPart("box", "surface" + n));
  refine.mockReturnValue(createPart("box", "relief"));
});
it("rolls back relief on a single lost contour even when mean fit remains high", async () => {
  for (const s of [
    [0.92, 0.86],
    [0.95, 0.95],
    [0.96, 0.96],
    [0.99, 0.93],
  ])
    render.mockReturnValueOnce({
      perView: s,
      fit: (s[0] + s[1]) / 2,
      panels: [],
    });
  const judge = vi.fn(async () => ({
    verdict: "better" as const,
    reason: "Cleaner surface.",
  }));
  const { part, steps } = await runSculptureHarness(source, frame, { judge });
  expect(steps.at(-1)).toMatchObject({
    phase: "relief",
    accepted: false,
    reviewer: "geometry",
  });
  expect(judge).toHaveBeenCalledTimes(1);
  expect(part.name).toBe("surface80");
});
it("preserves the reviewed shape when the relief judge cannot return a verdict", async () => {
  for (const fit of [0.88, 0.91, 0.95, 0.9495])
    render.mockReturnValueOnce({ perView: [fit], fit, panels: [] });
  const judge = vi
    .fn()
    .mockResolvedValueOnce({ verdict: "better", reason: "Cleaner contour." })
    .mockRejectedValueOnce(new Error("offline"));
  const { part, steps } = await runSculptureHarness(source, frame, { judge });
  expect(steps.at(-1)).toMatchObject({
    phase: "relief",
    reviewer: "unavailable",
    accepted: false,
  });
  expect(part.name).toBe("surface80");
});

function colorTrial(after: number[]) {
  refine.mockReturnValue(undefined);
  const colored = createPart("hull", "painted");
  colored.hull = { resolution: 80, bits: "" };
  paint.mockReturnValue(colored);
  render.mockReturnValue({ fit: 1, perView: [1, 1], panels: [] });
  for (const perView of [[0.4, 0.4], after]) {
    score.mockReturnValueOnce({
      perView,
      samples: 100,
      meanError: (perView[0] + perView[1]) / 2,
    });
  }
}
it("rolls back painted geometry if one view loses color accuracy", async () => {
  colorTrial([0.1, 0.5]);
  const { part, steps } = await runSculptureHarness(source, frame);
  expect(steps.at(-1)).toMatchObject({
    phase: "appearance",
    accepted: false,
    colorError: { before: 0.4, after: 0.3 },
  });
  expect(part.name).toBe("surface80");
});
it("sends measured color error to the visual judge and rolls back on a failed review", async () => {
  colorTrial([0.1, 0.1]);
  const judge = vi
    .fn()
    .mockResolvedValueOnce({ verdict: "better", reason: "Contour" })
    .mockRejectedValueOnce(new Error("offline"));
  const { part, steps } = await runSculptureHarness(source, frame, { judge });
  expect(judge.mock.calls[1][0]).toMatchObject({
    phase: "appearance",
    colorError: { before: 0.4, after: 0.1 },
  });
  expect(steps.at(-1)).toMatchObject({
    phase: "appearance",
    accepted: false,
    reviewer: "unavailable",
  });
  expect(part.name).toBe("surface80");
});
it("leaves explicitly chosen color in control during remodelling", async () => {
  colorTrial([0.1, 0.1]);
  await runSculptureHarness(source, frame, { color: "#107890" });
  expect(paint).not.toHaveBeenCalled();
  expect(make).toHaveBeenCalledWith(source, frame, 80, "#107890");
});
