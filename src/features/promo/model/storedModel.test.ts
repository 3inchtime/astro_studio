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
