import { expect, it } from "vitest";
import { Box3, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { confirmDraft, createSubject } from "./types";
import { exportModelBytes } from "./exportModel";
import { checkEmbeddedGlb } from "./glb";
import { draftFromGlb, parseModelGlb } from "./modelAssets";
import { buildGeometry, orientedModel, disposeObject } from "./buildScene";

it.each(["relative", "mm"] as const)(
  "round-trips a reviewed %s model with composed axes, scale, hierarchy and grounding",
  async (unit) => {
    const subject = createSubject(),
      draft = subject.draft;
    Object.assign(draft, {
      unit,
      heading: 90,
      upAxis: "Z",
      grounded: true,
      scale: 2,
    });
    Object.assign(draft.parts[0], {
      name: "Panel",
      dimensions: [100, 50, 20],
      color: "#b23b48",
      position: [0, 0, 30],
      repeat: 2,
      step: [180, 0, 0],
    });
    const revision = confirmDraft(subject).revisions[0];
    const bytes = await exportModelBytes(revision);
    expect(checkEmbeddedGlb(bytes)).toEqual({
      unit,
      grounded: true,
      studioEnvironment: false,
    });
    const portable = await parseModelGlb(bytes, false);
    const restored = await parseModelGlb(bytes, true);
    const { object, groundOffset } = orientedModel(
      buildGeometry(draft.parts),
      draft,
    );
    object.position.y = groundOffset;
    object.updateMatrixWorld(true);
    const expected = new Box3().setFromObject(object);
    const actual = new Box3().setFromObject(restored);
    expect(actual.min.distanceTo(expected.min)).toBeLessThan(1e-4);
    expect(actual.max.distanceTo(expected.max)).toBeLessThan(1e-4);
    expect(
      new Box3().setFromObject(portable).getSize(new Vector3()).x,
    ).toBeCloseTo(
      expected.getSize(new Vector3()).x * (unit === "mm" ? 0.001 : 1),
      5,
    );
    const meshes: Mesh[] = [];
    restored.traverse((n) => {
      if (n instanceof Mesh) meshes.push(n);
    });
    expect(meshes).toHaveLength(2);
    expect(restored.getObjectByName("Panel")?.userData.partId).toBe(
      draft.parts[0].id,
    );
    expect(
      (meshes[0].material as MeshStandardMaterial).color.getHexString(),
    ).toBe("b23b48");
    for (const root of [object, portable, restored]) disposeObject(root);
  },
);

it("retains an intentionally suspended product and restores its unit instead of grounding it on import", async () => {
  const subject = createSubject();
  subject.draft.unit = "mm";
  subject.draft.grounded = false;
  subject.draft.parts[0].position[1] = 1002;
  subject.draft.parts[0].dimensions[1] = 4;
  const bytes = await exportModelBytes(confirmDraft(subject).revisions[0]);
  const portable = checkEmbeddedGlb(bytes);
  const draft = draftFromGlb({
    name: "product.glb",
    modelAssetId: "local",
    path: "",
    portable,
  });
  expect(draft.unit).toBe("mm");
  expect(draft.grounded).toBe(false);
  const object = await parseModelGlb(bytes);
  expect(new Box3().setFromObject(object).min.y).toBeCloseTo(1000);
  disposeObject(object);
});

it("grounds the exported vertices of a rotated triangular panel", async () => {
  const subject = createSubject();
  Object.assign(subject.draft.parts[0], {
    kind: "extrude", profile: [[0, 1], [1, 0], [1, 1]], rotation: [0, 0, 45],
  });
  const bytes = await exportModelBytes(confirmDraft(subject).revisions[0]);
  const restored = await parseModelGlb(bytes, true);
  try {
    expect(new Box3().setFromObject(restored, true).min.y).toBeCloseTo(0, 6);
  } finally {
    disposeObject(restored);
  }
});
