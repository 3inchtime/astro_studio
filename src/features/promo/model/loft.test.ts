import { Mesh, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildGeometry, disposeObject } from "./buildScene";
import { exportModelBytes } from "./exportModel";
import { parseModelGlb } from "./modelAssets";
import { acceptProposedParts } from "./proposal";
import {
  confirmDraft,
  createPart,
  createSubject,
  validStoredModel,
  validateParts,
  type Vec2,
} from "./types";

function tapered() {
  const part = createPart("loft", "Shade");
  const profile: Vec2[] = [
    [-0.4, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.4, 0.5],
  ];
  part.position = [0, 0, 0];
  part.dimensions = [2, 3, 4];
  part.loft = {
    sections: [
      { id: "base", z: -0.5, profile },
      { id: "waist", z: 0, profile: profile.map(([x, y]) => [x / 2, y / 2]) },
      { id: "rim", z: 0.5, profile },
    ],
  };
  return part;
}

it.each([true, false])(
  "builds outward caps and tapered sides in the preview and exported GLB, mirror=%s",
  async (mirrorX) => {
    const part = tapered();
    part.loft!.mirrorX = mirrorX;
    const subject = createSubject();
    subject.draft.parts = [part];
    subject.draft.grounded = false;
    const saved = confirmDraft(subject);
    expect(validStoredModel(JSON.parse(JSON.stringify(saved)))).toBe(true);
    const objects = [
      buildGeometry([part]),
      await parseModelGlb(await exportModelBytes(saved.revisions[0])),
    ];
    for (const object of objects) {
      const ray = (origin: Vector3, direction: Vector3) =>
        new Raycaster(origin, direction).intersectObject(object, true)[0]
          ?.point;
      for (const sign of [-1, 1])
        expect(
          ray(new Vector3(0, 0, sign * 10), new Vector3(0, 0, -sign))?.z,
        ).toBeCloseTo(sign * 2);
      expect(ray(new Vector3(9, 0, 0), new Vector3(-1, 0, 0))?.x).toBeCloseTo(
        mirrorX ? 0.4 : 0.5,
      );
      disposeObject(object);
    }
  },
);

it("separates hard facets from smoothed side normals", () => {
  const part = tapered();
  const smooth = buildGeometry([part]);
  part.loft!.crease = true;
  const sharp = buildGeometry([part]);
  const normals = (object: typeof sharp) =>
    (
      object.getObjectByName(part.id)!.children[0] as Mesh
    ).geometry.getAttribute("normal");
  const smoothVectors = normals(smooth),
    sharpVectors = normals(sharp);
  const diagonal = (attribute: typeof smoothVectors) =>
    Array.from({ length: attribute.count }, (_, i) =>
      Math.abs(attribute.getX(i) * attribute.getY(i)),
    ).some((product) => product > 0.01);
  expect(diagonal(smoothVectors)).toBe(true);
  expect(diagonal(sharpVectors)).toBe(false);
  disposeObject(smooth);
  disposeObject(sharp);
});

it("rejects invalid profiles, station order, duplicate identifiers and excessive geometry", () => {
  const part = tapered(),
    [a, b] = part.loft!.sections;
  for (const sections of [
    [a],
    [a, { ...b, z: a.z }],
    [a, { ...b, id: a.id }],
    [a, { ...b, profile: b.profile.slice(1) }],
    [a, { ...b, profile: [...b.profile].reverse() }],
    [
      a,
      {
        ...b,
        profile: [b.profile[2], b.profile[0], b.profile[3], b.profile[1]],
      },
    ],
    [
      a,
      {
        ...b,
        profile: [
          [0, 0],
          [0.5, 0.5],
          [-0.6, 0.1],
          [0.2, -0.1],
        ],
      },
    ],
    Array.from({ length: 33 }, (_, i) => ({
      ...a,
      id: String(i),
      z: i / 33 - 0.5,
    })),
  ]) {
    expect(() =>
      validateParts([{ ...part, loft: { sections } as typeof part.loft }]),
    ).toThrow();
  }
  expect(() => validateParts([{ ...part, kind: "box" }])).toThrow();
});

it("keeps user-edited sections and rejects replacing a fixed loft with an unrelated primitive", () => {
  const part = tapered(),
    subject = createSubject();
  subject.draft.parts = [part];
  part.parameterEvidence.loft = { kind: "user" };
  const next = createPart("loft", "new");
  next.id = part.id;
  expect(acceptProposedParts(subject, [next], false).parts[0].loft).toEqual(
    part.loft,
  );
  expect(() =>
    acceptProposedParts(
      subject,
      [{ ...createPart("box", "new"), id: part.id }],
      false,
    ),
  ).toThrow("fixedParameter");
});

it("rejects mismatched point correspondence that collapses a strip between two valid rings", () => {
  const part = tapered();
  const [base, rim] = [part.loft!.sections[0], part.loft!.sections[2]];
  const reversedStart = [...rim.profile.slice(2), ...rim.profile.slice(0, 2)];
  expect(() =>
    validateParts([
      {
        ...part,
        loft: { sections: [base, { ...rim, profile: reversedStart }] },
      },
    ]),
  ).toThrow("invalidPart");
});
