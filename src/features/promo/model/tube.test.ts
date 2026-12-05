import { Box3, Mesh, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildGeometry, disposeObject } from "./buildScene";
import { fitPartToDrawing } from "./calibration";
import { exportModelBytes } from "./exportModel";
import { parseModelGlb } from "./modelAssets";
import { applyPartChange, simplePartChange } from "./partChange";
import { templateParts } from "./templates";
import {
  confirmDraft,
  createPart,
  createReference,
  createSubject,
  validateParts,
  type ModelPart,
} from "./types";

it("round-trips both axes of a 24 mm armrest cross section before and after widening the chair rails", async () => {
  const subject = createSubject();
  subject.draft.unit = "mm";
  subject.draft.parts = templateParts("tubeChair");
  const arm = subject.draft.parts.find((part) => part.name === "armrests");
  expect(arm?.kind).toBe("tube");
  for (const width of [540, 600]) {
    subject.draft.parts = subject.draft.parts.map((part) =>
      part.id === arm!.id
        ? applyPartChange(part, { field: "dimensions", axis: 0, value: width })
        : part,
    );
    const bytes = await exportModelBytes(confirmDraft(subject).revisions[0]);
    const scene = await parseModelGlb(bytes);
    scene.updateMatrixWorld(true);
    const rail = scene.getObjectByName("armrests")!;
    const size = new Box3().setFromObject(rail).getSize(new Vector3());
    expect(size.x).toBeCloseTo(width + 24, 3);
    expect(size.y).toBeCloseTo(24, 3);
    // Measure the left rail at its front end, where the tangent is parallel to Z.
    const end = new Box3();
    rail.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const position = mesh.geometry.getAttribute("position");
      for (let i = 0; i < position.count; ++i) {
        const v = new Vector3()
          .fromBufferAttribute(position, i)
          .applyMatrix4(mesh.matrixWorld);
        if (v.x < 0 && Math.abs(v.z - 210) < 0.001) end.expandByPoint(v);
      }
    });
    expect(end.getSize(new Vector3()).x).toBeCloseTo(24, 3);
    expect(end.getSize(new Vector3()).y).toBeCloseTo(24, 3);
    disposeObject(scene);
  }
});

it("validates tube paths, rejects degenerate reversals and bounds sweep complexity", () => {
  const part = createPart("tube", "rail");
  expect(() => validateParts([part])).not.toThrow();
  for (const tube of [
    undefined,
    { path: [[0, 0, 0]], diameter: 1 },
    {
      path: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      diameter: 1,
    },
    {
      path: [
        [0, 0, 0],
        [0.5, 0, 0],
        [0, 0, 0],
      ],
      diameter: 1,
    },
    {
      path: [
        [0, 0, 0],
        [0.6, 0, 0],
      ],
      diameter: 1,
    },
    {
      path: [
        [0, 0, 0],
        [0, NaN, 0],
      ],
      diameter: 1,
    },
    { path: Array(65).fill([0, 0, 0]), diameter: 1 },
    ...[0, -1, Infinity, NaN, 1e8].map((diameter) => ({
      path: [
        [0, 0, 0],
        [0.5, 0, 0],
      ],
      diameter,
    })),
  ]) {
    expect(() => validateParts([{ ...part, tube } as ModelPart])).toThrow();
  }
});

it("scales gauge once when applying an absolute ruler and preserves it on later fitting", () => {
  const draft = createSubject().draft;
  const rail = createPart("tube", "rail");
  draft.parts.push(rail);
  const view = createReference(
    "front",
    { assetId: "drawing", path: "" },
    100,
    100,
  );
  view.ruler = { a: [0, 0], b: [100, 0], length: 500 };
  const mm = fitPartToDrawing(
    draft,
    draft.parts[0].id,
    view,
    [0, 0],
    [100, 100],
  );
  const calibrated = mm.parts[1];
  expect(calibrated.tube?.diameter).toBeCloseTo(rail.tube!.diameter * 500);
  expect(calibrated.tube?.path).toEqual(rail.tube!.path);
  const refitted = fitPartToDrawing(mm, calibrated.id, view, [0, 0], [80, 70]);
  expect(refitted.parts[1].tube?.diameter).toBe(calibrated.tube!.diameter);
});

it("edits tube diameter or span independently, recording the selected parameter", () => {
  const tube = createPart("tube", "armrest");
  const diameter = simplePartChange("管径改为 2.4 cm", tube, "mm")!;
  expect(diameter).toEqual({ field: "diameter", value: 24 });
  const edited = applyPartChange(tube, diameter);
  expect(edited.tube?.diameter).toBe(24);
  expect(edited.dimensions).toEqual(tube.dimensions);
  expect(edited.parameterEvidence.diameter).toEqual({ kind: "user" });
  const wider = applyPartChange(
    edited,
    simplePartChange("扶手加宽到 600 mm", edited, "mm")!,
  );
  expect(wider.dimensions[0]).toBe(600);
  expect(wider.tube?.diameter).toBe(24);
  expect(() => applyPartChange(createPart("box", "panel"), diameter)).toThrow();
  expect(() =>
    applyPartChange(tube, { field: "diameter", value: 0 }),
  ).toThrow();
});

it("resolves a short rounded bend independently of the preceding straight run length", () => {
  const rail = createPart("tube", "asymmetric rail");
  rail.dimensions = [10000, 1, 20];
  rail.tube = {
    diameter: 1,
    path: [
      [-0.5, 0, 0],
      [0.5, 0, 0],
      [0.5, 0, 0.5],
    ],
  };
  const model = buildGeometry([rail]);
  const mesh = model.getObjectByName(rail.id)!.children[0] as Mesh;
  const vertices = mesh.geometry.getAttribute("position");
  const sections = new Set<number>();
  for (let i = 0; i < vertices.count; i++) {
    const z = vertices.getZ(i);
    if (vertices.getY(i) > 0.4999 && z > 0.001 && z < 1.5) sections.add(z);
  }
  expect(sections.size).toBeGreaterThanOrEqual(5);
  disposeObject(model);
});

it("recognizes a span correction when the request also asks to preserve tube diameter", () => {
  const rail = templateParts("tubeChair").find(
    (part) => part.name === "armrests",
  )!;
  expect(simplePartChange("扶手加宽 60 mm，管径保持不变", rail, "mm")).toEqual({
    field: "dimensions",
    axis: 0,
    value: 600,
  });
  expect(
    simplePartChange(
      "Increase armrest width by 60 mm, keep diameter unchanged",
      rail,
      "mm",
    ),
  ).toEqual({ field: "dimensions", axis: 0, value: 600 });
});

it("bounds the total number of tube faces across repeated parts before building meshes", () => {
  const rail = createPart("tube", "many bends");
  rail.tube = {
    path: Array.from({ length: 64 }, (_, i) => [
      i / 63 - 0.5,
      i % 2 ? 0.1 : 0,
      0,
    ]),
    diameter: 0.01,
  };
  rail.repeat = 100;
  expect(() => validateParts([rail])).not.toThrow();
  rail.repeat = 160;
  expect(() => validateParts([rail])).toThrow("complexity");
  rail.repeat = 1;
  const uniqueRails = Array.from({ length: 15 }, (_, i) => ({
    ...rail,
    id: String(i),
  }));
  expect(() => validateParts(uniqueRails)).toThrow("complexity");
});

it("mounts the chair backrest against the front of the rear rail", () => {
  const parts = templateParts("tubeChair");
  const back = parts.find((p) => p.name === "backrest")!;
  const arm = parts.find((p) => p.name === "armrests")!;
  const rearRailZ = arm.position[2] - arm.dimensions[2] / 2;
  const overlap =
    rearRailZ +
    arm.tube!.diameter / 2 -
    (back.position[2] - back.dimensions[2] / 2);
  expect(overlap).toBeGreaterThan(0);
  expect(overlap).toBeLessThan(arm.tube!.diameter / 2);
});
