import { Vector3 } from "three";
import { createPart, validateParts, type Vec3 } from "./types";
import type { Mask } from "./silhouette";
import { encodeSurfaceBytes, validSurfaceResolution } from "./surfaceHull";

export interface SculptureView {
  mask: Mask;
  azimuth: number;
  elevation: number;
  image?: ImageData;
}

export interface SculptureFrame {
  target: Vec3;
  height: number;
}

export function sculptureBasis(azimuth: number, elevation: number) {
  const a = (azimuth * Math.PI) / 180,
    e = (elevation * Math.PI) / 180;
  const right = new Vector3(Math.cos(a), 0, -Math.sin(a));
  const up = new Vector3(
    -Math.sin(a) * Math.sin(e),
    Math.cos(e),
    -Math.cos(a) * Math.sin(e),
  );
  return { right, up, direction: right.clone().cross(up) };
}

function projection(view: SculptureView, frame: SculptureFrame) {
  const { mask, azimuth, elevation } = view;
  if (
    !Number.isFinite(azimuth) ||
    !Number.isFinite(elevation) ||
    !Number.isInteger(mask.width) ||
    !Number.isInteger(mask.height) ||
    mask.width <= 0 ||
    mask.height <= 0 ||
    mask.solid.length !== mask.width * mask.height
  )
    throw new Error("invalidPart");
  const { right, up } = sculptureBasis(azimuth, elevation);
  const scale = frame.height / mask.height;
  const [x, y, w, h] = mask.bounds;
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0)
    throw new Error("noContour");
  return {
    mask,
    right,
    up,
    scale,
    horizontal: {
      axis: right,
      min: (x - mask.width / 2) * scale,
      max: (x + w - mask.width / 2) * scale,
    },
    vertical: {
      axis: up,
      min: (mask.height / 2 - y - h) * scale,
      max: (mask.height / 2 - y) * scale,
    },
  };
}

/** Bounds of a finite prism defined by one view and the strongest independent axis
 * of another. Tighten its AABB against all image bounds before rasterizing it. */
function samplingFrame(cameras: ReturnType<typeof projection>[]) {
  const strips = cameras.flatMap((camera) => [
    camera.horizontal,
    camera.vertical,
  ]);
  let bestScore = 0;
  let best:
    | {
        camera: (typeof cameras)[number];
        depth: Vector3;
        strip: (typeof strips)[number];
      }
    | undefined;
  for (const camera of cameras) {
    const depth = camera.right.clone().cross(camera.up);
    for (const strip of strips) {
      const score = Math.abs(depth.dot(strip.axis));
      if (score > bestScore) {
        bestScore = score;
        best = { camera, depth, strip };
      }
    }
  }
  if (!best || bestScore < 0.01) throw new Error("confirmDirections");
  const { camera, depth, strip } = best;
  const lo = new Vector3(Infinity, Infinity, Infinity),
    hi = lo.clone().negate();
  for (const u of [camera.horizontal.min, camera.horizontal.max])
    for (const v of [camera.vertical.min, camera.vertical.max])
      for (const s of [strip.min, strip.max]) {
        const point = camera.right
          .clone()
          .multiplyScalar(u)
          .addScaledVector(camera.up, v);
        point.addScaledVector(
          depth,
          (s - point.dot(strip.axis)) / depth.dot(strip.axis),
        );
        lo.min(point);
        hi.max(point);
      }
  for (let pass = 0; pass < 6; pass++)
    for (const { axis, min, max } of strips) {
      for (let i = 0; i < 3; i++) {
        const coefficient = axis.getComponent(i);
        if (Math.abs(coefficient) < 1e-6) continue;
        let lower = min,
          upper = max;
        for (let j = 0; j < 3; j++)
          if (j !== i) {
            const a = axis.getComponent(j) * lo.getComponent(j),
              b = axis.getComponent(j) * hi.getComponent(j);
            lower -= Math.max(a, b);
            upper -= Math.min(a, b);
          }
        const a = lower / coefficient,
          b = upper / coefficient;
        lo.setComponent(i, Math.max(lo.getComponent(i), Math.min(a, b)));
        hi.setComponent(i, Math.min(hi.getComponent(i), Math.max(a, b)));
      }
    }
  return { lo, hi };
}

/** Orthographic azimuth is measured in degrees from +Z towards +X, elevation from the horizon. */
export function reconstructSculpture(
  views: SculptureView[],
  frame: SculptureFrame,
  resolution: number,
  color?: string,
) {
  if (!validSurfaceResolution(resolution) || views.length > 64)
    throw new Error("complexity");
  if (
    !Number.isFinite(frame.height) ||
    frame.height <= 0 ||
    !frame.target.every(Number.isFinite)
  )
    throw new Error("invalidSize");
  const cameras = views.map((view) => projection(view, frame));
  const { lo, hi } = samplingFrame(cameras);
  const dimensions = hi.clone().sub(lo);
  if (dimensions.toArray().some((n) => n <= 0 || !Number.isFinite(n)))
    throw new Error("noContour");
  const center = hi.clone().add(lo).multiplyScalar(0.5);
  // One guard sample per side lets the surface close without moving the calibrated frame.
  dimensions.multiplyScalar(resolution / (resolution - 2));
  const step = dimensions.clone().divideScalar(resolution);
  const first = center
    .clone()
    .addScaledVector(dimensions, -0.5)
    .addScaledVector(step, 0.5);
  const projections = cameras.map(({ mask, right, up, scale }) => ({
    mask,
    u0: mask.width / 2 + first.dot(right) / scale,
    v0: mask.height / 2 - first.dot(up) / scale,
    du: right.clone().multiply(step).divideScalar(scale),
    dv: up.clone().multiply(step).divideScalar(-scale),
  }));
  const n = resolution,
    count = n ** 3;
  const occupied = new Uint8Array(count).fill(1);
  for (const { mask, u0, v0, du, dv } of projections) {
    let i = 0;
    for (let z = 0; z < n; z++)
      for (let y = 0; y < n; y++) {
        const u = u0 + du.y * y + du.z * z,
          v = v0 + dv.y * y + dv.z * z;
        for (let x = 0; x < n; x++, i++) {
          if (!occupied[i]) continue;
          const col = Math.floor(u + du.x * x),
            row = Math.floor(v + dv.x * x);
          if (
            col < 0 ||
            col >= mask.width ||
            row < 0 ||
            row >= mask.height ||
            !mask.solid[col + row * mask.width]
          )
            occupied[i] = 0;
        }
      }
  }
  const bytes = new Uint8Array(Math.ceil(count / 8));
  if (!occupied.includes(1)) throw new Error("noContour");
  for (let i = 0; i < count; i++) if (occupied[i]) bytes[i >> 3] |= 1 << i % 8;
  const part = createPart("hull", "Sculpture");
  part.position = center.add(new Vector3(...frame.target)).toArray();
  part.dimensions = dimensions.toArray();
  part.hull = {
    surfaceVersion: 1,
    resolution,
    bits: encodeSurfaceBytes(bytes),
  };
  if (color !== undefined) part.color = color;
  validateParts([part]);
  return part;
}
