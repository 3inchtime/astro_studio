import { Box3, Mesh, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildGeometry, disposeObject } from "./buildScene";
import { exportModelBytes } from "./exportModel";
import { parseModelGlb } from "./modelAssets";
import { restoreCamera } from "./cameraRecipe";
import { silhouetteMask } from "./silhouette";
import {
  confirmDraft,
  createPart,
  createSubject,
  validateParts,
  type Vec3,
} from "./types";
import { reconstructSculpture } from "./sculptureSurface";

it("registers oblique landscape and portrait silhouettes against their common camera target", () => {
  const center = new Vector3(1.3, 2.72, -1.18);
  const target: Vec3 = [1, 3, -1];
  const radius = 0.28;
  const views = [
    [22, 18, 180],
    [98, 31, 140],
    [208, -28, 122],
    [314, 9, 200],
  ].map(([azimuth, elevation, width]) => {
    const radians = Math.PI / 180;
    const position = new Vector3()
      .setFromSphericalCoords(4, (90 - elevation) * radians, azimuth * radians)
      .add(new Vector3(...target))
      .toArray() as Vec3;
    const height = 160;
    const camera = restoreCamera({
      id: "",
      name: "",
      modelRevision: "",
      up: [0, 1, 0],
      position,
      cameraTarget: target,
      projection: "orthographic",
      orthoHeight: 2,
      width,
      height,
      near: 0.01,
      far: 10,
      fov: 45,
      light: "studio",
      background: "#000000",
    });
    const ndc = center.clone().project(camera);
    const x0 = ((ndc.x + 1) * width) / 2,
      y0 = ((1 - ndc.y) * height) / 2;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (Math.hypot(x + 0.5 - x0, y + 0.5 - y0) < (radius * height) / 2)
          data[(x + width * y) * 4 + 3] = 255;
    return {
      mask: silhouetteMask({ data, width, height }),
      azimuth,
      elevation,
    };
  });
  const part = reconstructSculpture(
    views,
    { target, height: 2 },
    80,
    "#aabbcc",
  );
  expect(part.color).toBe("#aabbcc");
  expect(part.hull?.surfaceVersion).toBe(1);
  expect(atob(part.hull!.bits).length).toBe(80 ** 3 / 8);
  const object = buildGeometry([part]);
  const box = new Box3().setFromObject(object, true);
  expect(box.getCenter(new Vector3()).distanceTo(center)).toBeLessThan(0.035);
  for (const size of box.getSize(new Vector3()).toArray()) {
    expect(size).toBeGreaterThan(radius * 1.85);
    expect(size).toBeLessThan(radius * 2.5);
  }
  const mesh = object.getObjectByName(part.id)!.children[0] as Mesh;
  expect(mesh.geometry.index!.count / 3).toBeLessThan(100000);
  const normal = mesh.geometry.getAttribute("normal");
  expect(
    Array.from({ length: normal.count }, (_, i) =>
      Math.abs(normal.getX(i) * normal.getY(i) * normal.getZ(i)),
    ).filter((product) => product > 0.04).length,
  ).toBeGreaterThan(normal.count / 4);
  disposeObject(object);
});

it("keeps off-center occupancy in the same world frame through preview and GLB export", async () => {
  const part = createPart("hull", "Offset");
  const n = 32,
    bytes = new Uint8Array(n ** 3 / 8);
  for (let z = 4; z < 20; z++)
    for (let y = 8; y < 24; y++)
      for (let x = 16; x < 24; x++) {
        const i = x + n * (y + n * z);
        bytes[i >> 3] |= 1 << i % 8;
      }
  part.hull = {
    surfaceVersion: 1,
    resolution: n,
    bits: btoa(String.fromCharCode(...bytes)),
  };
  part.position = [7, 8, 9];
  part.dimensions = [4, 2, 8];
  const subject = createSubject();
  subject.draft.parts = [part];
  subject.draft.grounded = false;
  const saved = confirmDraft(subject);
  for (const object of [
    buildGeometry([part]),
    await parseModelGlb(await exportModelBytes(saved.revisions[0])),
  ]) {
    const box = new Box3().setFromObject(object, true);
    const expected = [
      [7, 7.5, 6],
      [8, 8.5, 10],
    ];
    [box.min, box.max].forEach((p, i) =>
      expect(p.distanceTo(new Vector3(...expected[i]))).toBeLessThan(0.05),
    );
    const hit = new Raycaster(
      new Vector3(7.5, 8, 20),
      new Vector3(0, 0, -1),
    ).intersectObject(object, true)[0];
    expect(hit?.point.z).toBeCloseTo(10, 1);
    disposeObject(object);
  }
});

it("rejects malformed, empty, or over-budget smooth fields before meshing", () => {
  const part = createPart("hull", "Validation");
  const n = 80;
  for (const bits of [
    "",
    "A".repeat(100),
    btoa("\0".repeat(n ** 3 / 8)),
    btoa("\x55".repeat(n ** 3 / 8)),
  ]) {
    part.hull = { surfaceVersion: 1, resolution: n, bits };
    expect(() => validateParts([part])).toThrow();
  }
});
