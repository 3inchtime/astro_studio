import { beforeEach, expect, it, vi } from "vitest";
import { proposePromo } from "../commands";
import { createPart, createSubject, type ModelDraft } from "./types";
import { runVisualRefinement } from "./visualRefinement";

vi.mock("../commands", () => ({ proposePromo: vi.fn() }));
const propose = vi.mocked(proposePromo);

function setup() {
  const subject = createSubject();
  const target = subject.draft.parts[0];
  target.id = "body";
  target.axisEvidence = { y: { kind: "user" } };
  subject.draft.parts.push(createPart("cylinder", "pin"));
  const controller = new AbortController();
  const options = {
    documentId: "doc",
    subject,
    instruction: "Curved yellow shell",
    referencePaths: ["/original"],
    signal: controller.signal,
    capture: vi.fn(
      async (draft: ModelDraft) => "render-" + draft.parts[0].dimensions[0],
    ),
    onProgress: vi.fn(),
  };
  return { options, controller, subject, target };
}
const patch = (value: number) => ({
  reason: "The shell is too narrow.",
  edits: [{ partId: "body", field: "dimensions", axis: 0, value }],
});
const better = {
  reason: "The curved outer edge follows the photo.",
  versusIncumbent: "better",
  versusInitial: "better",
};

beforeEach(() => {
  vi.resetAllMocks();
});

it("reuses the original and prior renders, keeps a judged improvement, and rolls back a regression", async () => {
  const { options, target, subject } = setup();
  propose
    .mockResolvedValueOnce(patch(2))
    .mockResolvedValueOnce(better)
    .mockResolvedValueOnce(patch(3))
    .mockResolvedValueOnce({ ...better, versusIncumbent: "worse" });
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({ accepted: 1, rounds: 2, stop: "rollback" });
  expect(result.draft.parts[0].dimensions).toEqual([2, 1, 1]);
  expect(target.dimensions).toEqual([1, 1, 1]);
  expect(result.draft.parts[0].axisEvidence?.y).toEqual({ kind: "user" });
  expect(result.draft.parts[0].axisEvidence?.x).toEqual({ kind: "inferred" });
  expect(result.draft.parts[1]).toEqual(subject.draft.parts[1]);
  expect(options.capture).toHaveBeenCalledTimes(3);
  expect(
    options.onProgress.mock.calls.find(([p]) => p.stage === "kept")?.[0].draft,
  ).toBe(result.draft);
  expect(
    propose.mock.calls.map(([, , ctx, paths, , pngs]) => [
      ctx.task,
      paths,
      pngs,
    ]),
  ).toEqual([
    ["critique_model_render", ["/original"], ["render-1"]],
    ["compare_model_renders", ["/original"], ["render-1", "render-2"]],
    ["critique_model_render", ["/original"], ["render-2"]],
    [
      "compare_model_renders",
      ["/original"],
      ["render-1", "render-2", "render-3"],
    ],
  ]);
  expect(options.onProgress.mock.calls.map(([p]) => p.stage)).toEqual([
    "critique",
    "compare",
    "kept",
    "critique",
    "compare",
    "rollback",
  ]);
});

it("limits an always-improving run to three candidate renders", async () => {
  const { options } = setup();
  for (const width of [2, 3, 4])
    propose.mockResolvedValueOnce(patch(width)).mockResolvedValueOnce(better);
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({ accepted: 3, rounds: 3, stop: "limit" });
  expect(result.draft.parts[0].dimensions[0]).toBe(4);
  expect(options.capture).toHaveBeenCalledTimes(4);
});

it.each([
  [{ partId: "unknown", field: "color", value: "#00ff00" }],
  [{ partId: "body", field: "dimensions", axis: 1, value: 2 }],
  [{ partId: "body", field: "kind", value: "tube" }],
  [{ partId: "body", field: "color", value: ["#00ff00"] }],
  [{ partId: "body", field: "dimensions", axis: 0, value: -1 }],
])(
  "rejects the entire patch containing invalid or locked edits",
  async (invalid) => {
    const { options, subject } = setup();
    propose.mockResolvedValueOnce({
      reason: "Adjust the shape",
      edits: [...patch(2).edits, invalid],
    });
    const result = await runVisualRefinement(options);
    expect(result).toMatchObject({
      accepted: 0,
      stop: "error",
      draft: subject.draft,
    });
    expect(options.capture).toHaveBeenCalledTimes(1);
  },
);

it("keeps the last accepted result after a later reviewer failure", async () => {
  const { options } = setup();
  propose
    .mockResolvedValueOnce(patch(2))
    .mockResolvedValueOnce(better)
    .mockResolvedValueOnce(patch(3))
    .mockRejectedValueOnce(new Error("service unavailable"));
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({ accepted: 1, stop: "error" });
  expect(result.draft.parts[0].dimensions[0]).toBe(2);
});

it("finishes without a second render when the critic sees no supported change", async () => {
  const { options } = setup();
  propose.mockResolvedValueOnce({ reason: "No clear discrepancy.", edits: [] });
  expect(await runVisualRefinement(options)).toMatchObject({
    accepted: 0,
    rounds: 1,
    stop: "matched",
  });
  expect(options.capture).toHaveBeenCalledTimes(1);
});

it("requires a clear improvement against both comparators", async () => {
  const { options } = setup();
  propose
    .mockResolvedValueOnce(patch(2))
    .mockResolvedValueOnce({ ...better, versusInitial: "uncertain" });
  expect(await runVisualRefinement(options)).toMatchObject({
    accepted: 0,
    stop: "rollback",
  });
});

it("aborts an in-flight comparison promptly and ignores its eventual response", async () => {
  const { options, controller } = setup();
  let resolveComparison!: (v: unknown) => void;
  let comparing!: () => void;
  const started = new Promise<void>((resolve) => {
    comparing = resolve;
  });
  propose.mockResolvedValueOnce(patch(2)).mockImplementationOnce(() => {
    comparing();
    return new Promise((resolve) => {
      resolveComparison = resolve;
    });
  });
  const refinement = runVisualRefinement(options);
  await started;
  controller.abort();
  await expect(refinement).rejects.toMatchObject({ name: "AbortError" });
  resolveComparison(better);
  await Promise.resolve();
  expect(options.onProgress.mock.calls.map(([p]) => p.stage)).toEqual([
    "critique",
    "compare",
  ]);
  expect(propose).toHaveBeenCalledTimes(2);
});

it("updates just the identified loft section and preserves the other stations", async () => {
  const { options, target } = setup();
  const profile = [
    [-0.4, -0.4],
    [0.4, -0.4],
    [0.4, 0.4],
    [-0.4, 0.4],
  ];
  Object.assign(target, {
    kind: "loft",
    loft: {
      sections: [
        { id: "front", z: -0.5, profile },
        { id: "rear", z: 0.5, profile },
      ],
    },
  });
  options.capture.mockImplementation(async (draft) =>
    JSON.stringify(draft.parts[0].loft),
  );
  const changed = [
    [-0.3, -0.4],
    [0.3, -0.4],
    [0.3, 0.2],
    [-0.3, 0.2],
  ];
  propose
    .mockResolvedValueOnce({
      reason: "Front section looks too tall.",
      edits: [
        {
          partId: "body",
          sectionId: "front",
          field: "sectionProfile",
          value: changed,
        },
      ],
    })
    .mockResolvedValueOnce(better)
    .mockResolvedValueOnce({ reason: "Matches", edits: [] });
  const result = await runVisualRefinement(options);
  expect(result.accepted).toBe(1);
  expect(result.draft.parts[0].loft?.sections.map((s) => s.profile)).toEqual([
    changed,
    profile,
  ]);
});

it("rejects a candidate when its fixed-camera pixels are identical to the incumbent", async () => {
  const { options } = setup();
  options.capture.mockResolvedValue("same pixels");
  propose.mockResolvedValueOnce(patch(2));
  expect(await runVisualRefinement(options)).toMatchObject({
    accepted: 0,
    stop: "rollback",
  });
  expect(propose).toHaveBeenCalledTimes(1);
});

it("accepts an absolute XYZ tuple and preserves evidence for a locked unchanged axis", async () => {
  const { options, target } = setup();
  target.parameterEvidence.dimensions = { kind: "user" };
  propose
    .mockResolvedValueOnce({
      reason: "The shell needs width and depth.",
      edits: [
        { partId: "body", field: "dimensions", value: [2, 1, 3] },
        { partId: "body", field: "position", value: [0, 0.5, -0.25] },
      ],
    })
    .mockResolvedValueOnce(better)
    .mockResolvedValueOnce({ reason: "Matches.", edits: [] });
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({ accepted: 1, stop: "matched" });
  expect(result.draft.parts[0]).toMatchObject({
    dimensions: [2, 1, 3],
    position: [0, 0.5, -0.25],
    axisEvidence: {
      x: { kind: "inferred" },
      y: { kind: "user" },
      z: { kind: "inferred" },
    },
  });
});

it.each([
  [{ partId: "body", field: "dimensions", value: [2, 2, 3] }],
  [{ partId: "body", field: "dimensions", value: [2, 1] }],
  [{ partId: "body", field: "dimensions", value: [2, 1, null] }],
  [
    { partId: "body", field: "dimensions", value: [2, 1, 3] },
    { partId: "body", field: "dimensions", axis: 0, value: 4 },
  ],
])(
  "rejects invalid, overlapping or locked vector edits atomically",
  async (...edits) => {
    const { options, subject } = setup();
    propose.mockResolvedValueOnce({ reason: "Adjust proportions.", edits });
    const result = await runVisualRefinement(options);
    expect(result).toMatchObject({
      accepted: 0,
      stop: "error",
      draft: subject.draft,
    });
    expect(options.capture).toHaveBeenCalledTimes(1);
  },
);

it("diagnoses invalid section coordinates and spends the next round retrying from the same render", async () => {
  const { options, target } = setup();
  const loft = createPart("loft", "shell");
  Object.assign(target, { kind: "loft", loft: loft.loft });
  const station = target.loft!.sections[0];
  const bad = {
    partId: "body",
    field: "sectionProfile",
    sectionId: station.id,
    value: station.profile.map(([x, y]) => [x * 1.96, y]),
  };
  propose
    .mockResolvedValueOnce({ reason: "Widen the shell", edits: [bad] })
    .mockResolvedValueOnce(patch(2))
    .mockResolvedValueOnce(better)
    .mockResolvedValueOnce({ reason: "Matches.", edits: [] });
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({ accepted: 1, rounds: 3, stop: "matched" });
  expect(options.capture).toHaveBeenCalledTimes(2);
  const [, , retryContext, , , pngs] = propose.mock.calls[1];
  expect(pngs).toEqual(["render-1"]);
  expect(retryContext.draft).toBe(options.subject.draft);
  const feedback = JSON.stringify(retryContext.validationFeedback);
  expect(feedback).toContain("body");
  expect(feedback).toContain(station.id);
  expect(feedback).toContain("sectionProfile");
  expect(feedback).toContain("[-0.5, 0.5]");
  expect(feedback).toContain("dimensions");
  const rejection = options.onProgress.mock.calls.find(
    ([p]) => p.stage === "rollback",
  )?.[0];
  expect(rejection?.validationFeedback).toEqual(
    retryContext.validationFeedback,
  );
  expect(propose.mock.calls[3][2].validationFeedback).toBeUndefined();
});

it("stops when the same invalid patch reappears with different prose and JSON key ordering", async () => {
  const { options } = setup();
  propose
    .mockResolvedValueOnce({
      reason: "Adjust size",
      edits: [{ partId: "body", field: "dimensions", axis: 1, value: 2 }],
    })
    .mockResolvedValueOnce({
      reason: "Taller",
      edits: [{ field: "dimensions", value: 2, partId: "body", axis: 1 }],
    });
  expect(await runVisualRefinement(options)).toMatchObject({
    rounds: 2,
    accepted: 0,
    stop: "error",
    detail: "fixedParameter",
  });
  expect(propose).toHaveBeenCalledTimes(2);
  const feedback = JSON.stringify(propose.mock.calls[1][2].validationFeedback);
  expect(feedback).toMatch(/locked/i);
  expect(feedback).toContain("dimensions");
  expect(options.capture).toHaveBeenCalledTimes(1);
});

it("counts each distinct invalid patch towards the same three rounds and never renders them", async () => {
  const { options } = setup();
  for (const value of [-1, -2, -3]) propose.mockResolvedValueOnce(patch(value));
  expect(await runVisualRefinement(options)).toMatchObject({
    rounds: 3,
    accepted: 0,
    stop: "error",
  });
  expect(propose).toHaveBeenCalledTimes(3);
  expect(options.capture).toHaveBeenCalledTimes(1);
});

it("retains the incumbent and stops immediately on provider failure during a validation retry", async () => {
  const { options } = setup();
  propose
    .mockResolvedValueOnce(patch(2))
    .mockResolvedValueOnce(better)
    .mockResolvedValueOnce(patch(-1))
    .mockRejectedValueOnce(new Error("offline"));
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({
    accepted: 1,
    rounds: 3,
    stop: "error",
    detail: "offline",
  });
  expect(result.draft.parts[0].dimensions[0]).toBe(2);
  expect(options.capture).toHaveBeenCalledTimes(2);
});

it("cancels a pending validation retry without issuing another critique", async () => {
  const { options, controller } = setup();
  propose.mockResolvedValueOnce(patch(-1));
  options.onProgress.mockImplementation((p) => {
    if (p.stage === "rollback") controller.abort();
  });
  await expect(runVisualRefinement(options)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(propose).toHaveBeenCalledTimes(1);
});

it("allows a shorter response after rejecting an oversized edit list", async () => {
  const { options } = setup();
  propose
    .mockResolvedValueOnce({
      reason: "Rework the assembly.",
      edits: Array.from({ length: 13 }, () => patch(2).edits[0]),
    })
    .mockResolvedValueOnce({ reason: "No supported change.", edits: [] });
  expect(await runVisualRefinement(options)).toMatchObject({
    rounds: 2,
    accepted: 0,
    stop: "matched",
  });
  expect(JSON.stringify(propose.mock.calls[1][2].validationFeedback)).toContain(
    "12",
  );
  expect(options.capture).toHaveBeenCalledTimes(1);
});

it("reviews a structural replacement before adopting it and preserves the original", async () => {
  const { options, subject } = setup();
  options.capture.mockImplementation(async draft => JSON.stringify(draft.parts));
  const removed = subject.draft.parts[1];
  propose.mockResolvedValueOnce({reason:"Replace an inferred component", edits:[
    {partId: removed.id, field:"removePart", value:null},
    {partId:"replacement",field:"addPart",value:{kind:"box",dimensions:[1,1,1],position:[0,0,0]}}
  ]}).mockResolvedValueOnce(better).mockResolvedValueOnce({reason:"Done",edits:[]});
  const result = await runVisualRefinement(options);
  expect(result.accepted).toBe(1);
  expect(result.draft.parts.map(p=>p.id)).toEqual(["body","replacement"]);
  expect(subject.draft.parts[1]).toBe(removed);
});

it("finishes an explicit relative edit when the candidate satisfies the original request", async () => {
  const {options, target}=setup();
  propose.mockResolvedValueOnce(patch(1.25))
    .mockResolvedValueOnce({...better,requestedChangeComplete:true});
  const result=await runVisualRefinement({...options,editing:true,instruction:"Make the body 25% wider."});
  expect(result).toMatchObject({accepted:1,rounds:1,stop:"matched"});
  expect(result.draft.parts[0].dimensions[0]).toBe(1.25);
  expect(propose.mock.calls[1][2]).toMatchObject({originalValues:[target]});
});
