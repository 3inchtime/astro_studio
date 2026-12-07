import { Vector3, type BufferGeometry } from "three";
import { type SculptureFrame, type SculptureView } from "./sculptureSurface";
import { prepareCamera } from "./sculptureCamera";
import { surfaceHullGeometry } from "./surfaceHullGeometry";
import { encodeSurfaceBytes, reliefDepth } from "./surfaceHull";
import { validateParts, type ModelPart } from "./types";

export interface SculptureReliefComparison {
  supportedVertices: number;
  movedVertices: number;
  meanResidualBefore: number;
  meanResidualAfter: number;
}

const DEPTH_STEPS = 10;
type Camera = NonNullable<ReturnType<typeof prepareCamera>>;
interface Observation {
  camera: Camera;
  x: number;
  y: number;
  dx: number;
  dy: number;
  tx: number;
  ty: number;
  sx: number;
  sy: number;
}

function pixel(camera: Camera, x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix + 1 >= camera.width || iy + 1 >= camera.height)
    return -1;
  const i = ix + iy * camera.width,
    { light, width } = camera;
  if (
    Math.min(light[i], light[i + 1], light[i + width], light[i + width + 1]) < 0
  )
    return -1;
  const u = x - ix,
    v = y - iy;
  return (
    (1 - v) * ((1 - u) * light[i] + u * light[i + 1]) +
    v * ((1 - u) * light[i + width] + u * light[i + width + 1])
  );
}

function observations(
  cameras: Camera[],
  i: number,
  normal: Vector3,
  range: number,
  cell: number,
) {
  const tangent = new Vector3(0, 1, 0);
  if (Math.abs(normal.y) > 0.85) tangent.set(1, 0, 0);
  tangent
    .cross(normal)
    .normalize()
    .multiplyScalar(cell * 0.65);
  const bitangent = normal.clone().cross(tangent);
  const result: Observation[] = [];
  for (const camera of cameras) {
    const { x, y, z } = camera.points[i];
    const ix = Math.round(x),
      iy = Math.round(y);
    if (ix < 1 || ix >= camera.width - 1 || iy < 1 || iy >= camera.height - 1)
      continue;
    const front = camera.depth[ix + iy * camera.width];
    if (!Number.isFinite(front) || front - z > cell) continue;
    // Every visible rim constrains the visual hull, including edge-on views.
    const r = Math.max(1, Math.ceil(cell * camera.right.length() * 0.8));
    if (
      pixel(camera, x - r, y) < 0 ||
      pixel(camera, x + r, y) < 0 ||
      pixel(camera, x, y - r) < 0 ||
      pixel(camera, x, y + r) < 0
    )
      return [];
    if (normal.dot(camera.direction) < 0.23) continue;
    result.push({
      camera,
      x,
      y,
      dx: -normal.dot(camera.right) * range,
      dy: -normal.dot(camera.up) * range,
      tx: tangent.dot(camera.right),
      ty: tangent.dot(camera.up),
      sx: bitangent.dot(camera.right),
      sy: bitangent.dot(camera.up),
    });
  }
  // Similar lines of sight do not resolve displacement along the surface normal.
  if (
    !result.some((a, i) =>
      result
        .slice(i + 1)
        .some((b) => a.camera.direction.dot(b.camera.direction) < 0.94),
    )
  )
    return [];
  return result;
}

// Compare the same three world-space patch samples across the visible input images.
function disagreement(views: Observation[], fraction: number) {
  let total = 0;
  for (let sample = 0; sample < 3; sample++) {
    let sum = 0,
      squares = 0;
    for (const o of views) {
      const value = pixel(
        o.camera,
        o.x + o.dx * fraction + (sample === 1 ? o.tx : sample === 2 ? o.sx : 0),
        o.y + o.dy * fraction + (sample === 1 ? o.ty : sample === 2 ? o.sy : 0),
      );
      if (value < 0) return Infinity;
      sum += value;
      squares += value * value;
    }
    total += Math.sqrt(
      Math.max(0, squares / views.length - (sum / views.length) ** 2),
    );
  }
  return total / 3;
}

function relaxOffsets(
  preferred: Float32Array,
  supported: Uint8Array,
  indices: ArrayLike<number>,
) {
  let offsets = preferred.slice();
  const sums = new Float32Array(offsets.length),
    counts = new Uint32Array(offsets.length);
  for (let i = 0; i < indices.length; i++) counts[indices[i]] += 2;
  for (let pass = 0; pass < 8; pass++) {
    sums.fill(0);
    for (let i = 0; i < indices.length; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j],
          b = indices[i + ((j + 1) % 3)];
        sums[a] += offsets[b];
        sums[b] += offsets[a];
      }
    const next = new Float32Array(offsets.length);
    for (let i = 0; i < next.length; i++)
      if (supported[i])
        next[i] = 0.16 * preferred[i] + (0.84 * sums[i]) / counts[i];
    offsets = next;
  }
  return offsets;
}

/** Shrink local displacements until every triangle still faces the original side. */
function preventFolds(
  offsets: Float32Array,
  vertices: Vector3[],
  normals: Vector3[],
  indices: ArrayLike<number>,
  range: number,
) {
  const moved = vertices.map((v) => v.clone()),
    a = new Vector3(),
    b = new Vector3(),
    face = new Vector3();
  for (let pass = 0; pass <= 8; pass++) {
    moved.forEach((v, i) =>
      v.copy(vertices[i]).addScaledVector(normals[i], -range * offsets[i]),
    );
    const rejected = new Set<number>();
    for (let i = 0; i < indices.length; i += 3) {
      const v = indices[i],
        w = indices[i + 1],
        u = indices[i + 2];
      face.crossVectors(
        a.subVectors(vertices[w], vertices[v]),
        b.subVectors(vertices[u], vertices[v]),
      );
      const area = face.lengthSq();
      if (
        area &&
        face.dot(
          a
            .subVectors(moved[w], moved[v])
            .cross(b.subVectors(moved[u], moved[v])),
        ) <
          0.12 * area
      ) {
        rejected.add(v);
        rejected.add(w);
        rejected.add(u);
      }
    }
    if (!rejected.size) return true;
    for (const v of rejected) offsets[v] *= 0.5;
  }
  return false;
}

function fit(
  part: ModelPart,
  views: SculptureView[],
  frame: SculptureFrame,
  geometry: BufferGeometry,
  onComparison?: (comparison: SculptureReliefComparison) => void,
) {
  const position = geometry.getAttribute("position"),
    normal = geometry.getAttribute("normal"),
    indices = geometry.index!.array;
  const translation = new Vector3(...part.position).sub(
    new Vector3(...frame.target),
  );
  const vertices = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).add(translation),
  );
  const normals = vertices.map((_, i) =>
    new Vector3().fromBufferAttribute(normal, i),
  );
  const cameras = views
    .map((view) => prepareCamera(view, frame, vertices, indices))
    .filter((c): c is Camera => !!c);
  if (cameras.length < 2) return;
  const n = part.hull!.resolution,
    cell = Math.max(...part.dimensions) / n,
    range = reliefDepth(part.dimensions, n);
  const preferred = new Float32Array(vertices.length),
    supported = new Uint8Array(vertices.length);
  const inputCosts = new Float32Array(vertices.length * (DEPTH_STEPS + 1));
  let measured = 0;
  for (let i = 0; i < vertices.length; i++) {
    const samples = observations(cameras, i, normals[i], range, cell);
    if (samples.length < 2) continue;
    const start = i * (DEPTH_STEPS + 1);
    const baseline = disagreement(samples, 0);
    if (!Number.isFinite(baseline)) continue;
    let best = baseline,
      bestStep = 0;
    for (let j = 0; j <= DEPTH_STEPS; j++) {
      const d = j / DEPTH_STEPS;
      const raw = j === 0 ? baseline : disagreement(samples, d);
      inputCosts[start + j] = Number.isFinite(raw) ? raw : 255;
      // The optical match must pay for moving a well-constrained silhouette surface.
      const cost = raw + 1.4 * d;
      if (cost < best) {
        best = cost;
        bestStep = j;
      }
    }
    supported[i] = 1;
    if (baseline - best > Math.max(0.9, baseline * 0.12)) {
      preferred[i] = bestStep / DEPTH_STEPS;
      measured++;
    }
  }
  if (measured < Math.max(12, vertices.length * 0.004)) return;
  const offsets = relaxOffsets(preferred, supported, indices);
  if (!preventFolds(offsets, vertices, normals, indices, range)) return;
  const bytes = Uint8Array.from(offsets, (d) => Math.round(255 * d));
  let before = 0,
    after = 0,
    moved = 0;
  for (let i = 0; i < bytes.length; i++)
    if (bytes[i]) {
      const j = i * (DEPTH_STEPS + 1),
        d = (bytes[i] / 255) * DEPTH_STEPS,
        low = Math.floor(d),
        t = d - low;
      before += inputCosts[j];
      after +=
        (1 - t) * inputCosts[j + low] +
        t * inputCosts[j + Math.min(low + 1, DEPTH_STEPS)];
      moved++;
    }
  // Re-evaluate the regularized, bounded candidate against the input photographs.
  if (moved < 12 || before - after < Math.max(0.4 * moved, 0.05 * before))
    return;
  if (onComparison) {
    let exactAfter = 0;
    for (let i = 0; i < bytes.length; i++)
      if (bytes[i]) {
        const samples = observations(cameras, i, normals[i], range, cell);
        exactAfter += disagreement(samples, bytes[i] / 255);
      }
    onComparison({
      supportedVertices: supported.reduce((a, b) => a + b, 0),
      movedVertices: moved,
      meanResidualBefore: before / moved,
      meanResidualAfter: exactAfter / moved,
    });
  }
  const result = {
    ...part,
    hull: { ...part.hull!, relief: encodeSurfaceBytes(bytes) },
  };
  validateParts([result]);
  return result;
}

/** Optional photo-consistency refinement. The returned bytes describe geometry only.
 * Missing coverage, ambiguous intensity, and a failed final comparison preserve the input. */
export function refineSculptureRelief(
  part: ModelPart,
  views: SculptureView[],
  frame: SculptureFrame,
  onComparison?: (comparison: SculptureReliefComparison) => void,
): ModelPart | undefined {
  if (
    part.kind !== "hull" ||
    part.hull?.surfaceVersion !== 1 ||
    part.hull.relief ||
    part.parentId ||
    part.repeat !== 1 ||
    part.rotation.some((v) => v !== 0) ||
    views.length > 64 ||
    views.filter((v) => v.image).length < 2 ||
    !(frame.height > 0) ||
    !Number.isFinite(frame.height)
  )
    return;
  validateParts([part]);
  const geometry = surfaceHullGeometry(part.hull, part.dimensions);
  try {
    return fit(part, views, frame, geometry, onComparison);
  } finally {
    geometry.dispose();
  }
}
