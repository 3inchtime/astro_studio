import { it, expect } from "vitest";
import {
  createSubject,
  confirmDraft,
  validStoredModel,
  createReference,
} from "./types";
import { createCameraRecipe } from "./cameraRecipe";
import { Box3, Vector3 } from "three";
it("validates an unknown document without throwing and rejects dangling or nonfinite values", () => {
  const s = confirmDraft(createSubject());
  const cam = createCameraRecipe(
    new Box3(new Vector3(0, 0, 0), new Vector3(1, 1, 1)),
    100,
    100,
  );
  s.cameras.push({ ...cam, name: "A", modelRevision: s.activeRevision! });
  expect(validStoredModel(s)).toBe(true);
  for (const bad of [
    null,
    {},
    [s],
    { ...s, draft: {} },
    { ...s, cameras: [{ ...cam, modelRevision: "gone" }] },
    {
      ...s,
      cameras: [
        { ...cam, position: [Infinity, 0, 0], modelRevision: s.activeRevision },
      ],
    },
    {
      ...s,
      references: [
        {
          ...createReference("front", { assetId: "r", path: "p" }, 10, 20),
          crop: [0, 0, -1, 6],
        },
      ],
    },
    { ...s, draft: { ...s.draft, parts: [{ id: "oops" }] } },
    { ...s, activeRevision: "deleted" },
  ])
    expect(validStoredModel(bad)).toBe(false);
});

it("persists a verified armrest comparison in its revision and rejects a corrupted measurement", () => {
  const s = createSubject();
  s.draft.armrestReview = {
    viewId: "front",
    partIds: ["rail"],
    band: [35, 68],
    targetSource: "manufacturer",
    sourceWidthMm: 563,
    targetWidthMm: 560,
    beforeMm: 470,
    afterMm: 560,
    method: "measured",
  };
  const confirmed = confirmDraft(s);
  expect(validStoredModel(JSON.parse(JSON.stringify(confirmed)))).toBe(true);
  s.draft.armrestReview.afterMm = NaN;
  expect(confirmed.revisions[0].draft.armrestReview?.afterMm).toBe(560);
  expect(validStoredModel(s)).toBe(false);
});

it("preserves editable program source in revisions and rejects ambiguous mixed drafts", () => {
  const subject = createSubject();
  const parts = subject.draft.parts;
  const code = "return new THREE.Group();";
  subject.draft = { ...subject.draft, parts: [], program: code };
  const confirmed = confirmDraft(subject);
  expect(validStoredModel(JSON.parse(JSON.stringify(confirmed)))).toBe(true);
  subject.draft.program = "changed after confirmation";
  expect(confirmed.revisions[0].draft.program).toBe(code);
  for (const overrides of [{ parts }, { program: " " }, { program: 42 }]) {
    expect(validStoredModel({ ...subject, draft: { ...subject.draft, ...overrides } })).toBe(false);
  }
});
