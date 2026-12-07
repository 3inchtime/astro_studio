import { beforeEach, expect, it, vi } from "vitest";
import { proposePromo } from "../commands";
import { createPart, createSubject, type ModelDraft } from "./types";
import { runVisualRefinement } from "./visualRefinement";

vi.mock("../commands", () => ({ proposePromo: vi.fn() }));
const propose = vi.mocked(proposePromo);
const judgment = {
  versusInitial: "same",
  versusIncumbent: "same",
  reason: "The overall silhouette is preserved.",
};
function vehicle() {
  const subject = createSubject();
  function box(id: string, y: number, x = 0, z = 0) {
    const p = createPart("box", id);
    p.id = id;
    p.position = [x, y, z];
    return p;
  }
  const body = box("body_shell", 1);
  body.dimensions = [2, 1, 4];
  const tires = ["front_left", "front_right", "rear_left", "rear_right"].map(
    (side, i) => box("tire_" + side, 0.5, i % 2 ? 1 : -1, i < 2 ? 1 : -1),
  );
  const arch = box("wheel_arch_front_left", 0.25, -1, 1);
  subject.draft.parts = [body, ...tires, arch];
  const captureContacts = vi.fn(
    async (draft: ModelDraft, _checks: unknown[]) =>
      "detail-" + draft.parts.at(-1)!.position[1],
  );
  const options = {
    documentId: "car",
    subject,
    instruction: "Fix contact",
    referencePaths: ["photo"],
    signal: new AbortController().signal,
    capture: vi.fn(async () => "whole"),
    captureContacts,
    onProgress: vi.fn(),
  };
  return { options, arch, subject };
}
beforeEach(() => vi.resetAllMocks());
const moveArch = {
  partId: "wheel_arch_front_left",
  field: "position",
  axis: 1,
  value: 0.5,
};
it("accepts a verified contact repair from the local images even when the whole render is identical", async () => {
  const { options, arch } = vehicle();
  propose
    .mockImplementationOnce(async (_kind, _prompt, ctx) => {
      const report = ctx.contacts as {
        checks: { id: string; partId: string }[];
      };
      const issue = report.checks.find((c) => c.partId === arch.id)!;
      return {
        reason: "Fit the arch.",
        edits: [{ partId: arch.id, field: "seatContact", value: issue.id }],
      };
    })
    .mockResolvedValueOnce(judgment);
  const out = await runVisualRefinement(options);
  expect(out).toMatchObject({
    accepted: 1,
    rounds: 1,
    stop: "matched",
    unresolvedContacts: 0,
  });
  expect(out.draft.parts.at(-1)!.position[1]).toBeCloseTo(0.5);
  expect(arch.position[1]).toBe(0.25);
  expect(propose.mock.calls[0][5]).toEqual(["whole", "detail-0.25"]);
  expect(propose.mock.calls[1][5]).toEqual([
    "whole",
    "whole",
    "detail-0.25",
    "detail-0.5",
  ]);
  expect(propose.mock.calls[1][2]).toMatchObject({
    candidateRender: 3,
    incumbentContactRender: 4,
    candidateContactRender: 5,
  });
  expect(options.captureContacts.mock.calls[1][1]).toEqual(
    options.captureContacts.mock.calls[0][1],
  );
});
it("rejects a new ground collision even if another part was repaired", async () => {
  const { options, subject } = vehicle();
  propose
    .mockResolvedValueOnce({
      reason: "Raise trim and lower body.",
      edits: [
        moveArch,
        { partId: "body_shell", field: "position", axis: 1, value: -1 },
      ],
    })
    .mockResolvedValueOnce({ reason: "No supported edit.", edits: [] });
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({
    accepted: 0,
    draft: subject.draft,
    unresolvedContacts: 1,
  });
  expect(propose.mock.calls[1][2].task).toBe("critique_model_render");
  expect(JSON.stringify(propose.mock.calls[1][2].validationFeedback)).toContain(
    "body_shell",
  );
});
it("rolls back a geometrically improved candidate if independent vision finds a regression", async () => {
  const { options, subject } = vehicle();
  propose
    .mockResolvedValueOnce({ reason: "Raise the arch", edits: [moveArch] })
    .mockResolvedValueOnce({ ...judgment, versusIncumbent: "worse" });
  expect(await runVisualRefinement(options)).toMatchObject({
    accepted: 0,
    stop: "rollback",
    draft: subject.draft,
    unresolvedContacts: 1,
  });
});

it("preserves a locked mirror housing when seating its detached mount would move both parts", async () => {
  const { options, subject } = vehicle();
  // Remove the protruding wheel arch so the only fault is the mirror assembly.
  subject.draft.parts.pop();
  const stem = createPart("box", "Right mirror stalk");
  Object.assign(stem, {
    id: "mirror_stalk_right",
    dimensions: [0.1, 0.1, 0.1],
    position: [1.3, 1, 0],
  });
  const housing = createPart("box", "Right mirror housing");
  Object.assign(housing, {
    id: "mirror_shell_right",
    dimensions: [0.2, 0.1, 0.1],
    position: [1.4, 1, 0],
    parameterEvidence: { position: { kind: "user" } },
  });
  subject.draft.parts.push(stem, housing);
  propose
    .mockImplementationOnce(async (_kind, _prompt, ctx) => {
      const report = ctx.contacts as {
        checks: { id: string; partId: string }[];
      };
      const issue = report.checks.find((c) => c.partId === stem.id)!;
      return {
        reason: "Seat the mount",
        edits: [{ partId: stem.id, field: "seatContact", value: issue.id }],
      };
    })
    .mockResolvedValueOnce({
      reason: "The attached housing is locked.",
      edits: [],
    });
  const result = await runVisualRefinement(options);
  expect(result).toMatchObject({
    draft: subject.draft,
    accepted: 0,
    unresolvedContacts: 1,
  });
  expect(housing.position).toEqual([1.4, 1, 0]);
  expect(stem.position).toEqual([1.3, 1, 0]);
  expect(
    propose.mock.calls.some(
      ([, , ctx]) => ctx.task === "compare_model_renders",
    ),
  ).toBe(false);
});
