import { beforeEach, expect, it, vi } from "vitest";
import { generateModelDraft } from "./generateModelDraft";
import { createReference, createSubject, type ModelDraft } from "./types";

const { propose, dispose, render, prepare } = vi.hoisted(() => ({
  propose: vi.fn(),
  dispose: vi.fn(),
  render: vi.fn(),
  prepare: vi.fn(),
}));
vi.mock("../commands", () => ({ proposePromo: propose }));
vi.mock("./proposal", async (original) => ({
  ...(await original<typeof import("./proposal")>()),
  prepareModelReference: prepare,
}));
vi.mock("./refinementRenderer", () => ({
  createProgramRenderer: async () => ({
    capture: (d: ModelDraft) => render(d.program),
    captureAlternate: async (d: ModelDraft) => "side " + d.program,
    dispose,
  }),
}));
beforeEach(() => {
  vi.resetAllMocks();
  render.mockImplementation(async (s) => "primary " + s);
  prepare.mockResolvedValue("/registered/photo");
});
function request() {
  return {
    subject: createSubject(),
    documentId: "doc",
    instruction: "brief",
    fresh: true,
    signal: new AbortController().signal,
    onOutput: vi.fn(),
    onDraft: vi.fn(),
    onProgress: vi.fn(),
  };
}
const assessment = {
  modelingServiceId: "saved-model",
  specification: "Observed silhouette and inferred back shape",
};
const decision = (preferred: string, nextChange: string | null) => ({
  preferred,
  reason: "visible difference",
  nextChange,
});
it("uses the reference, blockout renders, and both fixed views of each candidate; rejected edits remain transient", async () => {
  const req = request();
  req.subject.references = [
    createReference("front", { assetId: "r", path: "photo" }, 200, 180),
  ];
  for (const reply of [
    assessment,
    { program: "block" },
    { program: "detail" },
    decision("candidate", "narrow edge"),
    { program: "fix" },
    decision("baseline", null),
  ])
    propose.mockResolvedValueOnce(reply);
  const result = await generateModelDraft(req);
  expect(result.draft.program).toBe("detail");
  expect(req.onDraft.mock.calls.map(([d]) => d.program)).toEqual([
    "block",
    "detail",
  ]);
  expect(propose.mock.calls.map(([, , ctx]) => ctx.task)).toEqual([
    "program_assess",
    "program_blockout",
    "program_detail",
    "program_compare",
    "program_correct",
    "program_compare",
  ]);
  expect(
    propose.mock.calls.every((call) => call[3][0] === "/registered/photo"),
  ).toBe(true);
  expect(
    propose.mock.calls.slice(1).every((call) => call[6] === "saved-model"),
  ).toBe(true);
  expect(propose.mock.calls[2][5]).toEqual(["primary block", "side block"]);
  expect(propose.mock.calls[3][5]).toEqual([
    "primary block",
    "side block",
    "primary detail",
    "side detail",
  ]);
  expect(dispose).toHaveBeenCalledOnce();
});
it("provides existing source and views for a conversational edit and retains identity on rollback", async () => {
  const req = request();
  req.fresh = false;
  req.subject.draft = { ...req.subject.draft, parts: [], program: "original" };
  for (const reply of [
    assessment,
    { program: "edited" },
    decision("baseline", null),
  ])
    propose.mockResolvedValueOnce(reply);
  expect((await generateModelDraft(req)).draft).toBe(req.subject.draft);
  expect(propose.mock.calls[1][2].currentProgram).toBe("original");
  expect(propose.mock.calls[1][5]).toEqual([
    "primary original",
    "side original",
  ]);
});
it("feeds an invalid generated candidate back to the model before comparing", async () => {
  const req = request();
  render.mockImplementation(async (code) => {
    if (code === "invalid") throw new Error("invalid material");
    return "primary " + code;
  });
  for (const reply of [
    assessment,
    { program: "block" },
    { program: "invalid" },
    { program: "repaired" },
    decision("candidate", null),
  ])
    propose.mockResolvedValueOnce(reply);
  expect((await generateModelDraft(req)).draft.program).toBe("repaired");
  expect(propose.mock.calls[3][2]).toMatchObject({
    rejectedProgram: "invalid",
    validationError: "invalid material",
  });
});

it("keeps a saved program unchanged when its rendered review finds no correction", async () => {
  const req = request();
  req.subject.draft = { ...req.subject.draft, parts: [], program: "saved" };
  propose.mockResolvedValueOnce(assessment).mockResolvedValueOnce({
    reason: "Both views match the brief",
    nextChange: null,
  });
  const result = await generateModelDraft({
    ...req,
    fresh: false,
    reviewOnly: true,
  });
  expect(result.draft).toBe(req.subject.draft);
  expect(result.review.stop).toBe("matched");
  expect(propose.mock.calls.map(([, , context]) => context.task)).toEqual([
    "program_assess",
    "program_review",
  ]);
  expect(propose.mock.calls[1][5]).toEqual(["primary saved", "side saved"]);
});
