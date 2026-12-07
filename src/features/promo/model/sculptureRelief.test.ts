import { Mesh, Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildGeometry, disposeObject } from "./buildScene";
import { createPart, validateParts } from "./types";
import { refineSculptureRelief } from "./sculptureRelief";
import type { SculptureView } from "./sculptureSurface";

function volume() {
  const n = 32,
    bytes = new Uint8Array(n ** 3 / 8);
  for (let z = 4; z < 24; z++)
    for (let y = 4; y < 28; y++)
      for (let x = 4; x < 28; x++) {
        const i = x + n * (y + n * z);
        bytes[i >> 3] |= 1 << i % 8;
      }
  const part = createPart("hull", "Panel");
  part.position = [0, 0, 0];
  part.hull = {
    resolution: n,
    surfaceVersion: 1,
    bits: btoa(String.fromCharCode(...bytes)),
  };
  return part;
}

function images(flat = false): SculptureView[] {
  const width = 96,
    height = 96;
  return [-33, -15, 0, 18, 37].map((azimuth) => {
    const a = (azimuth * Math.PI) / 180;
    const data = new Uint8ClampedArray(4 * width * height),
      solid = new Uint8Array(width * height);
    // A marked surface seen under five calibrated projections. The markings
    // independently agree at z=0.2, behind the draft's z=0.25 front face.
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const u = (x + 0.5 - width / 2) / height,
          v = (height / 2 - y - 0.5) / height;
        const wx = (u + 0.2 * Math.sin(a)) / Math.cos(a);
        if (Math.abs(wx) > 0.4 || Math.abs(v) > 0.4) continue;
        const i = x + y * width;
        const tone = flat
          ? 140
          : 140 +
            58 * Math.sin(34 * wx + 11 * v) +
            28 * Math.cos(61 * wx - 7 * v);
        data.fill(tone, 4 * i, 4 * i + 3);
        data[4 * i + 3] = 255;
        solid[i] = 1;
      }
    return {
      azimuth,
      elevation: 0,
      mask: { solid, width, height, bounds: [0, 0, width, height] },
      image: { data, width, height } as ImageData,
    };
  });
}

it("recovers supported inward depth and preserves it as portable surface geometry", () => {
  const part = volume();
  let gain = 0;
  const refined = refineSculptureRelief(
    part,
    images(),
    { target: [0, 0, 0], height: 1 },
    (report) => {
      expect(report.supportedVertices).toBeGreaterThanOrEqual(
        report.movedVertices,
      );
      gain = report.meanResidualBefore - report.meanResidualAfter;
    },
  );
  expect(gain).toBeGreaterThan(1);
  expect(refined?.hull?.relief).toBeTruthy();
  expect(part.hull?.relief).toBeUndefined();
  const restored = JSON.parse(JSON.stringify(refined));
  validateParts([restored]);
  const object = buildGeometry([restored]);
  const ray = new Raycaster(new Vector3(0, 0, 2), new Vector3(0, 0, -1));
  expect(ray.intersectObject(object, true)[0].point.z).toBeCloseTo(0.2, 1);
  expect(ray.intersectObject(object, true)[0].point.z).toBeLessThan(0.225);
  const mesh = object.getObjectByName(part.id)!.children[0] as Mesh;
  expect(atob(refined!.hull!.relief!).length).toBe(
    mesh.geometry.getAttribute("position").count,
  );
  disposeObject(object);
});

it("leaves textureless or unobserved surfaces untouched and rejects corrupt offsets", () => {
  const part = volume(),
    frame = { target: part.position, height: 1 };
  expect(refineSculptureRelief(part, images(true), frame)).toBeUndefined();
  expect(refineSculptureRelief(part, [], frame)).toBeUndefined();
  part.hull!.relief = btoa("truncated");
  expect(() => validateParts([part])).toThrow();
});
