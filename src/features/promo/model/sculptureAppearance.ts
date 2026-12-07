import { Vector3 } from "three";
import { prepareCamera } from "./sculptureCamera";
import type { SculptureRender } from "./sculptureReview";
import type { SculptureFrame, SculptureView } from "./sculptureSurface";
import { encodeSurfaceBytes } from "./surfaceHull";
import { surfaceHullGeometry } from "./surfaceHullGeometry";
import {
  fixedEvidence,
  validateParts,
  type ModelPart,
  type Vec3,
} from "./types";

type Camera = NonNullable<ReturnType<typeof prepareCamera>>;
interface Observation {
  rgb: Vec3;
  weight: number;
}

function observe(
  camera: Camera,
  view: SculptureView,
  vertex: number,
  normal: Vector3,
  frame: SculptureFrame,
): Observation | undefined {
  const facing = normal.dot(camera.direction);
  if (facing < 0.22) return;
  const { x, y, z } = camera.points[vertex];
  const u = Math.round(x),
    v = Math.round(y);
  if (u < 1 || v < 1 || u >= camera.width - 1 || v >= camera.height - 1) return;
  // At a slant, the pixel center may lie slightly ahead of its vertex. Test
  // all four neighbors as well to avoid borrowing color across occlusion edges.
  const pixel = u + v * camera.width;
  const tolerance = (frame.height / camera.height) * (1.5 / facing);
  for (const offset of [0, -1, 1, -camera.width, camera.width]) {
    const front = camera.depth[pixel + offset];
    if (
      !Number.isFinite(front) ||
      camera.light[pixel + offset] < 0 ||
      front - z > tolerance
    )
      return;
  }
  const image = view.image!;
  const ix = Math.floor(((x + 0.5) * image.width) / camera.width),
    iy = Math.floor(((y + 0.5) * image.height) / camera.height);
  const i = ix + iy * image.width;
  if (!view.mask.solid[i] || image.data[4 * i + 3] < 128) return;
  return {
    rgb: [image.data[4 * i], image.data[4 * i + 1], image.data[4 * i + 2]],
    weight: facing * facing,
  };
}

function consensus(samples: Observation[]): Vec3 {
  const total = samples.reduce((s, v) => s + v.weight, 0);
  const median = [0, 1, 2].map((channel) => {
    samples.sort((a, b) => a.rgb[channel] - b.rgb[channel]);
    let sum = 0;
    for (const sample of samples) {
      sum += sample.weight;
      if (sum >= total / 2) return sample.rgb[channel];
    }
    return 0;
  });
  const rgb: Vec3 = [0, 0, 0];
  let weights = 0;
  for (const sample of samples) {
    const distance = Math.max(
      ...sample.rgb.map((v, j) => Math.abs(v - median[j])),
    );
    // Bounded influence suppresses specular flashes, mismatched views and
    // small registration errors. The median remains usable for sharp boundaries.
    const weight = sample.weight * Math.max(0, 1 - (distance / 48) ** 2) ** 2;
    for (let j = 0; j < 3; j++) rgb[j] += weight * sample.rgb[j];
    weights += weight;
  }
  return weights ? (rgb.map((v) => v / weights) as Vec3) : (median as Vec3);
}

// Estimate a broad directional illumination field using variation within
// similar chromaticities. The per-group mean absorbs the material's own color.
// Fit in display space since the photographic transfer function is unknown.
function diffuseField(colors: (Vec3 | undefined)[], normals: Vector3[]) {
  const stride = Math.max(1, Math.ceil(colors.length / 3500));
  const points: { n: Vector3; group: number; log: number }[] = [];
  for (let i = 0; i < colors.length; i += stride) {
    const rgb = colors[i];
    if (!rgb) continue;
    const max = Math.max(...rgb);
    if (max < 16 || max > 248) continue;
    const group =
      Math.round((6 * rgb[0]) / max) * 49 +
      Math.round((6 * rgb[1]) / max) * 7 +
      Math.round((6 * rgb[2]) / max);
    points.push({ n: normals[i], group, log: Math.log(max) });
  }
  let direction = new Vector3(0, 1, 0),
    strength = 0,
    bestLoss = Infinity;
  const means = new Float64Array(343),
    counts = new Uint16Array(343),
    values = new Float64Array(points.length);
  for (const p of points) counts[p.group]++;
  // Test axis and diagonal lights. Penalize stronger corrections so diffuse or
  // ambiguous references keep their observed albedo ratios.
  for (const light of [
    new Vector3(-0.45, 0.75, 0.5),
    new Vector3(0, 1, 0),
    new Vector3(0, 0, 1),
    new Vector3(0, 0, -1),
    new Vector3(1, 0, 0),
    new Vector3(-1, 0, 0),
    new Vector3(1, 1, 1),
    new Vector3(1, 1, -1),
    new Vector3(-1, 1, -1),
  ]) {
    light.normalize();
    for (const amplitude of [0, 0.18, 0.36, 0.54]) {
      means.fill(0);
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        values[i] =
          p.log - Math.log(1 - amplitude * (1 - Math.max(0, p.n.dot(light))));
        means[p.group] += values[i];
      }
      let loss = 0;
      for (let i = 0; i < points.length; i++) {
        const g = points[i].group;
        if (counts[g] >= 10)
          loss += Math.min(0.45, Math.abs(values[i] - means[g] / counts[g]));
      }
      loss += amplitude * 0.025 * points.length;
      if (loss < bestLoss) {
        bestLoss = loss;
        direction = light;
        strength = amplitude;
      }
    }
  }
  return (n: Vector3) =>
    1 / (1 - strength * (1 - Math.max(0, n.dot(direction))));
}

// Bridge small gaps in visibility only along adjacent, similarly oriented faces.
// A disconnected surface can never borrow samples across empty space.
function fillSamplingGaps(
  colors: (Vec3 | undefined)[],
  normals: Vector3[],
  indices: ArrayLike<number>,
) {
  const neighbors = colors.map(() => new Set<number>());
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j],
        b = indices[i + ((j + 1) % 3)];
      if (normals[a].dot(normals[b]) < 0.65) continue;
      neighbors[a].add(b);
      neighbors[b].add(a);
    }
  }
  let current = colors;
  for (let ring = 0; ring < 2; ring++) {
    const next = current.slice();
    for (let i = 0; i < current.length; i++) {
      if (current[i]) continue;
      const samples = Array.from(neighbors[i], (j) => current[j]).filter(
        (c): c is Vec3 => !!c,
      );
      if (samples.length < 2) continue;
      const first = samples[0];
      if (samples.some((c) => c.some((v, k) => Math.abs(v - first[k]) > 32)))
        continue;
      next[i] = first.map(
        (_, k) => samples.reduce((sum, c) => sum + c[k], 0) / samples.length,
      ) as Vec3;
    }
    current = next;
  }
  return current;
}

export function recoverSculptureAppearance(
  part: ModelPart,
  views: SculptureView[],
  frame: SculptureFrame,
): ModelPart | undefined {
  const hull = part.hull;
  if (
    part.kind !== "hull" ||
    hull?.surfaceVersion !== 1 ||
    hull.colors ||
    part.parentId ||
    part.repeat !== 1 ||
    part.rotation.some((v) => v !== 0) ||
    fixedEvidence(part.parameterEvidence.color) ||
    !Number.isFinite(frame.height) ||
    frame.height <= 0 ||
    views.length > 64 ||
    views.filter((v) => v.image).length < 2
  )
    return;
  validateParts([part]);
  const geometry = surfaceHullGeometry(hull, part.dimensions);
  try {
    const position = geometry.getAttribute("position"),
      normal = geometry.getAttribute("normal");
    const translation = new Vector3(...part.position).sub(
      new Vector3(...frame.target),
    );
    const vertices = Array.from({ length: position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(position, i).add(translation),
    );
    const normals = vertices.map((_, i) =>
      new Vector3().fromBufferAttribute(normal, i),
    );
    const observations: Observation[][] = vertices.map(() => []);
    let cameras = 0;
    for (const view of views) {
      const camera = prepareCamera(
        view,
        frame,
        vertices,
        geometry.index!.array,
      );
      if (!camera) continue;
      cameras++;
      for (let i = 0; i < vertices.length; i++) {
        const sample = observe(camera, view, i, normals[i], frame);
        if (sample) observations[i].push(sample);
      }
    }
    if (cameras < 2) return;
    const colors = observations.map((samples) =>
      samples.length ? consensus(samples) : undefined,
    );
    const observed = colors.filter((c): c is Vec3 => !!c);
    if (observed.length < Math.max(24, vertices.length * 0.08)) return;
    const chromatic = observed.filter(
      (c) => Math.max(...c) - Math.min(...c) > 23,
    ).length;
    const dark = observed.filter((c) => Math.max(...c) < 68).length;
    // A uniformly neutral, diffuse clay study offers no distinguishable paint
    // from which to infer albedo. A substantially dark finish is distinct evidence.
    if (chromatic < observed.length * 0.025 && dark < observed.length * 0.6)
      return;
    const gain = diffuseField(colors, normals);
    const filled = fillSamplingGaps(colors, normals, geometry.index!.array);
    const bytes = new Uint8Array(3 * vertices.length);
    const fallback = [1, 3, 5].map((start) =>
      parseInt(part.color.slice(start, start + 2), 16),
    );
    for (let i = 0; i < colors.length; i++) {
      const rgb = filled[i];
      if (!rgb) {
        bytes.set(fallback, 3 * i);
        continue;
      }
      const scale = Math.min(gain(normals[i]), 255 / Math.max(1, ...rgb));
      for (let j = 0; j < 3; j++) bytes[3 * i + j] = Math.round(rgb[j] * scale);
    }
    const candidate = {
      ...part,
      color: "#ffffff",
      hull: { ...hull, colors: encodeSurfaceBytes(bytes) },
    };
    validateParts([candidate]);
    return candidate;
  } finally {
    geometry.dispose();
  }
}

/** Equal-weight per-view mean absolute RGB error over joint foreground only.
 * This is for appearance-only candidates sharing an identical mesh and camera set. */
export function scoreSculptureAppearance(
  render: SculptureRender,
  views: SculptureView[],
) {
  if (render.panels.length !== views.length) return;
  const perView: number[] = [];
  let samples = 0;
  for (const [v, panel] of render.panels.entries()) {
    const { image, mask } = views[v];
    if (!image || image.width !== mask.width || image.height !== mask.height)
      return;
    let total = 0,
      count = 0;
    for (let y = 0; y < panel.height; y++)
      for (let x = 0; x < panel.width; x++) {
        const i =
          Math.floor(((x + 0.5) * image.width) / panel.width) +
          image.width * Math.floor(((y + 0.5) * image.height) / panel.height);
        const p = 4 * (x + y * panel.width);
        if (
          !mask.solid[i] ||
          image.data[i * 4 + 3] < 128 ||
          !panel.pixels[p + 3]
        )
          continue;
        for (let j = 0; j < 3; j++)
          total += Math.abs(panel.pixels[p + j] - image.data[i * 4 + j]);
        count++;
      }
    if (!count) return;
    samples += count;
    perView.push(total / (count * 3 * 255));
  }
  if (samples)
    return {
      meanError: perView.reduce((a, b) => a + b, 0) / perView.length,
      worstError: Math.max(...perView),
      perView,
      samples,
    };
}
