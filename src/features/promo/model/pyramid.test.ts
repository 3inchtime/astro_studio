import { expect, it } from "vitest";
import { templateParts } from "./templates";
import { applyPartChange, simplePartChange } from "./partChange";
import { confirmDraft, createSubject, validateParts } from "./types";
import { buildGeometry, disposeObject } from "./buildScene";
import { Mesh } from "three";

it("preserves the saved pyramid while replacing its envelope or raising its roof", () => {
  const subject = createSubject();
  subject.draft.parts = templateParts("louvrePyramid");
  const saved = confirmDraft(subject).revisions[0].draft.parts[0];
  const edit = (text: string) =>
    applyPartChange(saved, simplePartChange(text, saved, "mm")!);
  const copper = edit("外立面改为铜板"),
    raised = edit("高度改为26米");
  expect(raised.dimensions).toEqual([35000, 26000, 35000]);
  expect(copper.dimensions).toEqual(saved.dimensions);
  expect(copper.opacity).toBe(1);
  expect(saved.opacity).toBeLessThan(1);
  const objects = [saved, copper].map((p) => buildGeometry([p]));
  const meshes = objects.map((g) => g.children[0].children as Mesh[]);
  expect(meshes[0][1].geometry.attributes.position.array).toEqual(
    meshes[1][1].geometry.attributes.position.array,
  );
  objects.forEach(disposeObject);
  expect(() => validateParts([{ ...saved, opacity: 1.01 }])).toThrow();
});
