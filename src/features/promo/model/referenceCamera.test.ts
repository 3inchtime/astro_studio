import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  fitDrawingCamera,
  fitPhotoCamera,
  parseReferenceCamera,
} from "./referenceCamera";

import { createReference } from "./types";

describe("photo review camera", () => {
  it("rejects unusable photo registration, including reversed or degenerate bounds", () => {
    const valid = {
      azimuth: 30,
      elevation: 12,
      bounds: [0.04, 0.3, 0.97, 0.86],
    };
    expect(parseReferenceCamera(valid)).toEqual(valid);
    for (const bounds of [
      [0.9, 0, 0.3, 1],
      [0, 0, 1, 0],
      [0, 0, 1.3, 1],
    ]) {
      expect(parseReferenceCamera({ ...valid, bounds })).toBeUndefined();
    }
    expect(parseReferenceCamera({ ...valid, elevation: NaN })).toBeUndefined();
  });

  it("frames a displaced object in the estimated photo box at the requested aspect and angle", () => {
    const root = new Group();
    const object = new Mesh(new BoxGeometry(2, 1, 4), new MeshBasicMaterial());
    object.position.set(5, 2, -6);
    root.add(object);
    const bounds: [number, number, number, number] = [0.12, 0.21, 0.9, 0.82];
    const camera = fitPhotoCamera(root, 832, 760, {
      azimuth: 30,
      elevation: 10,
      bounds,
    });
    const p = object.geometry.getAttribute("position");
    const vertices = Array.from({ length: p.count }, (_, i) =>
      new Vector3()
        .fromBufferAttribute(p, i)
        .applyMatrix4(object.matrixWorld)
        .project(camera),
    );
    const xs = vertices.map((v) => (v.x + 1) / 2),
      ys = vertices.map((v) => (1 - v.y) / 2);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...ys),
      bottom = Math.max(...ys);
    expect((left + right) / 2).toBeCloseTo((bounds[0] + bounds[2]) / 2, 3);
    expect((top + bottom) / 2).toBeCloseTo((bounds[1] + bounds[3]) / 2, 3);
    expect(
      Math.max(
        (right - left) / (bounds[2] - bounds[0]),
        (bottom - top) / (bounds[3] - bounds[1]),
      ),
    ).toBeCloseTo(1, 2);
    expect(camera.position.x).toBeGreaterThan(5);
    expect(camera.position.z).toBeGreaterThan(-6);
  });
});

it("retains a registered drawing's origin and fits an unscaled side view without changing its direction", () => {
  const side = createReference(
    "right",
    { assetId: "side", path: "side.png" },
    300,
    200,
  );
  const shape = new Mesh(new BoxGeometry(4, 2, 6));
  shape.position.set(8, 4, 3);
  const fitted = fitDrawingCamera(shape, side);
  const projected = shape.position.clone().project(fitted);
  expect(projected.x).toBeCloseTo(0);
  expect(projected.y).toBeCloseTo(0);
  expect(fitted.getWorldDirection(new Vector3()).x).toBeCloseTo(-1);
  const registered = fitDrawingCamera(
    shape,
    { ...side, origin: [147, 91] },
    0.05,
  );
  const worldOrigin = new Vector3().project(registered);
  expect((worldOrigin.x + 1) * 150).toBeCloseTo(147);
  expect((1 - worldOrigin.y) * 100).toBeCloseTo(91);
});
