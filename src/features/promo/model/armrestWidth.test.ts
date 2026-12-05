import { Box3, Vector3 } from "three";
import { buildGeometry, disposeObject, orientedModel } from "./buildScene";
import { exportModelBytes } from "./exportModel";
import { parseModelGlb } from "./modelAssets";
import { expect, it } from "vitest";
import {
  fitArmrestWidth,
  measureArmrestBand,
  measureArmrestWidth,
} from "./armrestWidth";
import { silhouetteMask } from "./silhouette";
import { createPart, createReference, createSubject, type Vec3 } from "./types";
import { templateParts } from "./templates";

function drawing(clipped = false) {
  const width = 120,
    height = 80;
  const data = new Uint8ClampedArray(width * height * 4);
  function ink(x: number, y: number) {
    data[(y * width + x) * 4 + 3] = 255;
  }
  for (let y = 20; y < 34; y++)
    for (let x = clipped ? 0 : 15; x < 105; x++) {
      if (x < 24 || x >= 96 || y === 26) ink(x, y);
    }
  ink(1, 21);
  ink(114, 30);
  const view = createReference(
    "front",
    { assetId: "source", path: "" },
    240,
    160,
  );
  view.ruler = { a: [0, 100], b: [100, 100], length: 300 };
  return { view, mask: silhouetteMask({ width, height, data }) };
}

it("measures the user-selected oriented pixel band in millimetres and excludes isolated ink", () => {
  const { view, mask } = drawing();
  expect(measureArmrestBand(view, mask, [42, 64])).toEqual({
    band: [42, 64],
    leftPx: 30,
    rightPx: 210,
    mmPerPixel: 3,
    sourceWidthMm: 540,
  });
  expect(() => measureArmrestBand(view, drawing(true).mask, [42, 64])).toThrow(
    "noContour",
  );
  expect(() => measureArmrestBand(view, mask, [80, 95])).toThrow("noContour");
  expect(() =>
    measureArmrestBand({ ...view, ruler: undefined }, mask, [42, 64]),
  ).toThrow("scaleFirst");
  expect(() =>
    measureArmrestBand({ ...view, direction: "right" }, mask, [42, 64]),
  ).toThrow();
  expect(() => measureArmrestBand(view, mask, [-1, 90])).toThrow();
});

function chair(pair: boolean) {
  const draft = createSubject().draft;
  draft.unit = "mm";
  draft.parts = templateParts("tubeChair");
  const arm = draft.parts.find((p) => p.name === "armrests")!;
  if (pair) {
    const rail = createPart("tube", "left");
    rail.position = [-270, 645, 0];
    rail.dimensions = [1, 1, 420];
    rail.tube = {
      diameter: 24,
      path: [
        [0, 0, -0.5],
        [0, 0, 0.5],
      ],
    };
    draft.parts = draft.parts.filter((p) => p !== arm);
    const other = {
      ...structuredClone(rail),
      id: "right",
      name: "right",
      position: [270, 645, 0] as Vec3,
    };
    draft.parts.push(rail, other);
    return { draft, ids: [rail.id, other.id] };
  }
  return { draft, ids: [arm.id] };
}

it.each([true, false])(
  "rebuilds true outside widths with fixed gauge and an unchanged center (separate rails %s)",
  (pair) => {
    const { draft, ids } = chair(pair);
    const before = structuredClone(draft);
    expect(measureArmrestWidth(draft, ids)).toBeCloseTo(564, 4);
    const result = fitArmrestWidth(draft, ids, 624);
    expect(result.beforeMm).toBeCloseTo(564, 4);
    expect(result.afterMm).toBeCloseTo(624, 3);
    expect(result.sourceWidthMm).toBe(624);
    expect(draft).toEqual(before);
    expect(result.draft.parts.filter((p) => !ids.includes(p.id))).toEqual(
      before.parts.filter((p) => !ids.includes(p.id)),
    );
    const arms = result.draft.parts.filter((p) => ids.includes(p.id));
    expect(arms.every((p) => p.tube?.diameter === 24)).toBe(true);
    if (pair) expect(arms.map((p) => p.position[0])).toEqual([-300, 300]);
    else expect(arms[0].dimensions[0]).toBeCloseTo(600);
    expect(() => fitArmrestWidth(draft, ids, 624, 530)).toThrow(
      "armrestFitRejected",
    );
    expect(() => fitArmrestWidth(draft, ids, 624, 564)).toThrow(
      "armrestFitRejected",
    );
    expect(fitArmrestWidth(draft, ids, 624, 600).afterMm).toBeCloseTo(600, 3);
  },
);

it("respects locks, including a surviving arm's transform and members mounted to a selected tube", () => {
  const { draft, ids } = chair(true);
  const arm = draft.parts.find((p) => p.id === ids[0])!;
  arm.parameterEvidence.position = { kind: "observed", viewId: "front" };
  expect(() => fitArmrestWidth(draft, ids, 624)).toThrow("fixedParameter");
  arm.parameterEvidence = {};
  draft.parts[0].parentId = arm.id;
  expect(() => fitArmrestWidth(draft, ids, 624)).toThrow("unaligned");
  draft.parts[0].parentId = undefined;
  const u = chair(false);
  u.draft.parts.find((p) => p.id === u.ids[0])!.axisEvidence = {
    x: { kind: "user" },
  };
  expect(() => fitArmrestWidth(u.draft, u.ids, 624)).toThrow("fixedParameter");
});

it("moves a repeated pair symmetrically at draft scale 2 and refuses overlapping rails", () => {
  const { draft, ids } = chair(true);
  draft.parts = draft.parts.filter((p) => p.id !== ids[1]);
  const arm = draft.parts.find((p) => p.id === ids[0])!;
  arm.repeat = 2;
  arm.step = [540, 0, 0];
  draft.scale = 2;
  const result = fitArmrestWidth(draft, [arm.id], 1248);
  const edited = result.draft.parts.find((p) => p.id === arm.id)!;
  expect(edited.position[0]).toBeCloseTo(-300);
  expect(edited.step[0]).toBeCloseTo(600);
  expect(result.afterMm).toBeCloseTo(1248);
  expect(() => fitArmrestWidth(draft, [arm.id], 30)).toThrow();
});

it("rejects ambiguous bands and edits which would move an asymmetric rail's midpoint", () => {
  const { mask, view } = drawing();
  for (let y = 20; y < 27; y++)
    for (let x = 15; x < 40; x++) mask.solid[y * mask.width + x] = 0;
  expect(() => measureArmrestBand(view, mask, [40, 68])).toThrow("noContour");
  const { draft, ids } = chair(false);
  const rail = draft.parts.find((p) => p.id === ids[0])!;
  rail.tube!.path = rail.tube!.path.map(([x, y, z]) => [x / 2 + 0.25, y, z]);
  expect(() => fitArmrestWidth(draft, ids, 624)).toThrow("armrestFitRejected");
});

it("exports the independently fitted twin rails with the measured overall span and gauge", async () => {
  const { draft, ids } = chair(true);
  const fitted = fitArmrestWidth(draft, ids, 624);
  const bytes = await exportModelBytes({
    id: "review",
    name: "Chair",
    features: [],
    references: [],
    draft: fitted.draft,
  });
  const scene = await parseModelGlb(bytes);
  scene.updateMatrixWorld(true);
  try {
    const envelope = new Box3();
    for (const side of ["left", "right"]) {
      const bounds = new Box3().setFromObject(
        scene.getObjectByName(side)!,
        true,
      );
      expect(bounds.getSize(new Vector3()).x).toBeCloseTo(24, 3);
      envelope.union(bounds);
    }
    expect(envelope.getSize(new Vector3()).x).toBeCloseTo(624, 3);
    expect(envelope.getCenter(new Vector3()).x).toBeCloseTo(0, 3);
  } finally {
    disposeObject(scene);
  }
});

it.each([false, true])(
  "translates both rotated rails along world X only (nested parent: %s)",
  (nested) => {
    const { draft, ids } = chair(true);
    const seat = draft.parts.find((p) => p.name === "seat")!;
    const back = draft.parts.find((p) => p.name === "backrest")!;
    if (nested) {
      back.parentId = seat.id;
      seat.rotation = [16, -9, 23];
      back.rotation = [-5, 18, 7];
    }
    draft.heading = 12;
    draft.scale = 1.2;
    const arms = ids.map((id) => draft.parts.find((p) => p.id === id)!);
    for (const arm of arms) {
      if (nested) arm.parentId = arm === arms[0] ? back.id : seat.id;
      arm.rotation = [-3, 11, 8];
      arm.parameterEvidence.diameter = { kind: "user" };
    }
    function meshBounds(model: typeof draft) {
      const object = orientedModel(buildGeometry(model.parts), model).object;
      object.updateMatrixWorld(true);
      try {
        return model.parts.map((p) =>
          new Box3().setFromObject(
            object.getObjectByName(p.id)!.children[0],
            true,
          ),
        );
      } finally {
        disposeObject(object);
      }
    }
    const before = meshBounds(draft);
    const selectedBounds = (bounds: Box3[]) =>
      bounds.reduce(
        (box, b, i) => (ids.includes(draft.parts[i].id) ? box.union(b) : box),
        new Box3(),
      );
    const width = selectedBounds(before).getSize(new Vector3()).x;
    expect(measureArmrestWidth(draft, ids)).toBeCloseTo(width, 6);
    const fitted = fitArmrestWidth(draft, [...ids].reverse(), width + 80);
    const after = meshBounds(fitted.draft);
    expect(fitted.afterMm).toBeCloseTo(width + 80, 6);
    for (const [index, part] of draft.parts.entries()) {
      const armIndex = ids.indexOf(part.id);
      const dx = armIndex === -1 ? 0 : armIndex === 0 ? -40 : 40;
      for (const key of ["min", "max"] as const) {
        const displacement = after[index][key].clone().sub(before[index][key]);
        expect(displacement.x).toBeCloseTo(dx, 6);
        expect(displacement.y).toBeCloseTo(0, 6);
        expect(displacement.z).toBeCloseTo(0, 6);
      }
      const next = fitted.draft.parts[index];
      if (armIndex === -1) expect(next).toBe(part);
      else {
        expect(next.tube).toEqual(part.tube);
        expect(next.rotation).toEqual(part.rotation);
        expect(next.parameterEvidence).toEqual(part.parameterEvidence);
      }
    }
  },
);

it.each(["separate", "repeated", "single"])(
  "supports a second accepted calibration without adding field locks (%s)",
  (arrangement) => {
    const { draft, ids } = chair(arrangement !== "single");
    if (arrangement === "repeated") {
      draft.parts = draft.parts.filter((p) => p.id !== ids[1]);
      ids.pop();
      const arm = draft.parts.find((p) => p.id === ids[0])!;
      arm.repeat = 2;
      arm.step = [540, 0, 0];
    }
    const first = fitArmrestWidth(draft, ids, 624, 590);
    const accepted = {
      ...first.draft,
      armrestReview: {
        viewId: "front",
        partIds: ids,
        band: [42, 64] as [number, number],
        targetSource: "drawing" as const,
        sourceWidthMm: 624,
        targetWidthMm: 624,
        beforeMm: 564,
        afterMm: 590,
        method: "ai" as const,
      },
    };
    const second = fitArmrestWidth(accepted, ids, 624);
    expect(second.beforeMm).toBeCloseTo(590, 3);
    expect(second.afterMm).toBeCloseTo(624, 3);
    expect(accepted.armrestReview.afterMm).toBe(590);
    expect(
      second.draft.parts
        .filter((p) => ids.includes(p.id))
        .every((p) => p.tube?.diameter === 24),
    ).toBe(true);
  },
);

it("keeps unsupported single-rail and repeated transforms explicit", () => {
  const { draft, ids } = chair(false);
  const arm = draft.parts.find((p) => p.id === ids[0])!;
  arm.rotation[1] = 15;
  expect(() => fitArmrestWidth(draft, ids, 624)).toThrow("unaligned");
  arm.repeat = 2;
  arm.step = [540, 0, 0];
  expect(() => fitArmrestWidth(draft, ids, 624)).toThrow("unaligned");
});
