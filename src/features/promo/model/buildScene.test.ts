import { expect, it } from "vitest";
import { Box3, Vector3 } from "three";
import { buildGeometry, disposeObject } from "./buildScene";
import {
  createPart,
  validateParts,
  confirmDraft,
  createSubject,
} from "./types";
it("retains stable IDs in nested repeated parts and precise extents", () => {
  const part = {
    ...createPart("box", "facade"),
    dimensions: [8, 2, 2] as [number, number, number],
    position: [0, 1, 0] as [number, number, number],
  };
  const children = {
    ...createPart("cylinder", "window"),
    parentId: part.id,
    dimensions: [1, 1, 1] as [number, number, number],
    repeat: 3,
    step: [2, 0, 0] as [number, number, number],
  };
  const obj = buildGeometry([part, children]);
  expect(obj.getObjectByName(children.id)?.children.length).toBe(3);
  expect(new Box3().setFromObject(obj).getSize(new Vector3()).x).toBe(
    9 / 2 + 4,
  );
  disposeObject(obj);
});
it("rejects invalid evidence, excessive repeats, and cyclic proposals", () => {
  const part = createPart("box", "a");
  expect(() => validateParts([{ ...part, repeat: 40000 }])).toThrow();
  expect(() => validateParts([{ ...part, parentId: part.id }])).toThrow();
  expect(() => validateParts([{ ...part, dimensions: [0, 1, 1] }])).toThrow();
});
it("keeps confirmed geometry independent of future edits", () => {
  const subject = createSubject();
  const confirmed = confirmDraft(subject);
  const size = confirmed.revisions[0].draft.parts[0].dimensions[0];
  confirmed.draft.parts[0].dimensions[0]++;
  expect(confirmed.revisions[0].draft.parts[0].dimensions[0]).toBe(size);
});
