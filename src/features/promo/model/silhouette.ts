import { hasConfirmedDirection } from "./types";
import { BufferGeometry, Float32BufferAttribute } from "three";
import {
  calibrate,
  imageToWorld,
  orientedSize,
  scaleConflicts,
} from "./calibration";
import {
  createPart,
  type Axis,
  type ModelPart,
  type ReferenceView,
  type Vec3,
} from "./types";
type Raster = Pick<ImageData, "width" | "height" | "data">;
export interface Mask {
  solid: Uint8Array;
  width: number;
  height: number;
  bounds: [number, number, number, number];
}
/** Estimate the uniform studio backdrop from the border, including its noise floor.
 * Enclosed pixels matching this backdrop are air even if a headband or cable surrounds them. */
function photoBackdrop({ width, height, data }: Raster) {
  const rgb: number[][] = [[], [], []];
  const sample = (x: number, y: number) => {
    const i = 4 * (y * width + x);
    for (let c = 0; c < 3; c++) rgb[c].push(data[i + c]);
  };
  for (let i = 0; i < 32; i++) {
    const x = Math.round(((width - 1) * i) / 31),
      y = Math.round(((height - 1) * i) / 31);
    sample(x, 0);
    sample(x, height - 1);
    sample(0, y);
    sample(width - 1, y);
  }
  const median = rgb.map(
    (channel) => [...channel].sort((a, b) => a - b)[channel.length >> 1],
  );
  const noise = rgb[0]
    .map((_, i) => Math.max(...median.map((m, c) => Math.abs(m - rgb[c][i]))))
    .sort((a, b) => a - b);
  const spread = noise[Math.floor(noise.length * 0.8)];
  if (spread > 16) return undefined;
  return { color: median, threshold: Math.max(6, spread * 2 + 3) };
}

export function silhouetteMask(
  raster: Raster,
  mode: "drawing" | "photo" = "drawing",
): Mask {
  const { width: w, height: h, data } = raster;
  // A transparent cutout uses alpha directly. For a flat paper background, flood from
  // the sheet border so an enclosed outline represents the solid inside it.
  const alpha =
    [0, w - 1, w * (h - 1), w * h - 1].filter((i) => data[4 * i + 3] < 20)
      .length >= 3;
  const corners = [0, w - 1, w * (h - 1), w * h - 1];
  const backdrop =
    mode === "photo" && !alpha ? photoBackdrop(raster) : undefined;
  const paper =
    backdrop?.color ??
    [0, 1, 2].map(
      (c) => corners.map((i) => data[4 * i + c]).sort((a, b) => a - b)[1],
    );
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < ink.length; i++) {
    const contrast = Math.max(
      ...paper.map((v, c) => Math.abs(data[i * 4 + c] - v)),
    );
    ink[i] = Number(
      alpha
        ? data[i * 4 + 3] > 80
        : data[i * 4 + 3] > 80 && contrast > (backdrop?.threshold ?? 40),
    );
  }
  if (!alpha && !backdrop) {
    const seen = new Uint8Array(w * h),
      queue = new Int32Array(w * h);
    let count = 0,
      scan = 0;
    function visit(i: number) {
      if (!ink[i] && !seen[i]) {
        seen[i] = 1;
        queue[count++] = i;
      }
    }
    for (let x = 0; x < w; x++) {
      visit(x);
      visit((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      visit(y * w);
      visit(y * w + w - 1);
    }
    while (scan < count) {
      const i = queue[scan++],
        x = i % w;
      if (x > 0) visit(i - 1);
      if (x + 1 < w) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i + w < seen.length) visit(i + w);
    }
    for (let i = 0; i < ink.length; i++) ink[i] = Number(!seen[i]);
  }
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0,
    area = 0;
  for (let i = 0; i < ink.length; i++)
    if (ink[i]) {
      const x = i % w,
        y = Math.floor(i / w);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y + 1);
      area++;
    }
  if (area < 10 || x1 - x0 < 2 || y1 - y0 < 2) throw new Error("noContour");
  return {
    solid: ink,
    width: w,
    height: h,
    bounds: [x0, y0, x1 - x0, y1 - y0],
  };
}
export interface HullSample {
  view: ReferenceView;
  mask: Mask;
}
type Hull = NonNullable<ModelPart["hull"]>;
function decodeHull(h: Hull) {
  return Uint8Array.from(atob(h.bits), (c) => c.charCodeAt(0));
}
export function hullFilled(h: Hull, x: number, y: number, z: number) {
  const i = x + h.resolution * (y + h.resolution * z);
  return !!(decodeHull(h)[i >> 3] & (1 << i % 8));
}
function axes(v: ReferenceView): [number, number] {
  if (v.direction === "top" || v.direction === "plan") return [0, 2];
  if (v.direction === "right" || v.direction === "left") return [2, 1];
  return [0, 1];
}
export type AxisSources = Partial<Record<Axis, string>>;
export interface AxisConflict {
  axis: Axis;
  readings: { viewId: string; value: number }[];
}

export function measureSilhouettes(
  samples: HullSample[],
  sources: AxisSources = {},
) {
  if (!samples.length) throw new Error("addReference");
  if (!samples.every(({ view }) => hasConfirmedDirection(view)))
    throw new Error("confirmDirections");
  const views = samples.some((s) => s.view.projection === "orthographic")
    ? samples.filter((s) => s.view.projection === "orthographic")
    : [samples[0]];
  const dimensions: Vec3 = [0, 0, 0],
    position: Vec3 = [0, 0, 0];
  const ordered = [...views].sort(
    (a, b) => Number(!!calibrate(b.view)) - Number(!!calibrate(a.view)),
  );
  const physical = ordered.some(({ view }) => !!calibrate(view));
  const evidence: ModelPart["axisEvidence"] = {};
  const measured = new Map<Axis, AxisConflict["readings"]>();
  const viewScales: Record<string, number> = {};
  // Calibrated views establish physical axes before unmeasured views inherit a shared scale.
  for (const { view, mask } of ordered) {
    const [ax, ay] = axes(view),
      [x, y, w, h] = mask.bounds,
      viewSize = orientedSize(view);
    const pw = (w * viewSize[0]) / mask.width,
      ph = (h * viewSize[1]) / mask.height;
    const userScale = calibrate(view);
    const scale =
      userScale ??
      (dimensions[ay]
        ? dimensions[ay] / ph
        : dimensions[ax]
          ? dimensions[ax] / pw
          : 1 / Math.max(pw, ph));
    viewScales[view.id] = scale;
    const center = imageToWorld(
      view,
      [
        ((x + w / 2) * viewSize[0]) / mask.width,
        ((y + h / 2) * viewSize[1]) / mask.height,
      ],
      scale,
    );
    for (const [axis, value] of [
      [ax, pw * scale],
      [ay, ph * scale],
    ]) {
      const key = (["x", "y", "z"] as const)[axis];
      if (userScale) {
        const readings = measured.get(key) ?? [];
        readings.push({ viewId: view.id, value });
        measured.set(key, readings);
      }
      if (!dimensions[axis] || (userScale && sources[key] === view.id)) {
        dimensions[axis] = value;
        position[axis] = center[axis];
        evidence[(["x", "y", "z"] as const)[axis]] = {
          kind: view.projection === "sketch" ? "inferred" : "observed",
          viewId: view.id,
          point: [
            (x * viewSize[0]) / mask.width,
            (y * viewSize[1]) / mask.height,
          ],
        };
      }
    }
  }
  const maximum = Math.max(...dimensions);
  for (let i = 0; i < 3; i++)
    if (!dimensions[i]) dimensions[i] = maximum * 0.45;
  return {
    views,
    position,
    dimensions,
    evidence,
    unit: physical ? ("mm" as const) : ("relative" as const),
    conflicts: [...measured].flatMap(([axis, readings]) => {
      const values = readings.map((r) => r.value);
      return scaleConflicts(Math.min(...values), Math.max(...values))
        ? [{ axis, readings }]
        : [];
    }),
    viewScales,
  };
}

export function makeHull(
  samples: HullSample[],
  name: string,
  sources: AxisSources = {},
) {
  const { views, position, dimensions, evidence, unit, conflicts, viewScales } =
    measureSilhouettes(samples, sources);
  const part = createPart("hull", name);
  // An explicitly placed origin registers a drawing to model space. Until it is
  // placed, fit the silhouette bounds so unregistered scans can still be studied.
  const samplingWindows = views.map(({ view, mask }) => {
    const window = [...mask.bounds];
    if (view.originMarked && view.projection === "orthographic") {
      const [ax, ay] = axes(view);
      const signs = [
        view.direction === "right" || view.direction === "rear" ? -1 : 1,
        ay === 2 ? 1 : -1,
      ];
      const size = orientedSize(view);
      [ax, ay].forEach((axis, i) => {
        const selected = sources[(["x", "y", "z"] as const)[axis]];
        if (selected && selected !== view.id && calibrate(view)) return;
        const ratio = (i === 0 ? mask.width : mask.height) / size[i];
        const scale = viewScales[view.id];
        const span = (dimensions[axis] / scale) * ratio;
        const center =
          (view.origin[i] + (signs[i] * position[axis]) / scale) * ratio;
        window[i] = center - span / 2;
        window[i + 2] = span;
      });
    }
    return { view, mask, window };
  });
  const resolution = 24,
    bytes = new Uint8Array(resolution ** 3 / 8);
  let occupied = 0;
  for (let z = 0; z < resolution; z++)
    for (let y = 0; y < resolution; y++)
      for (let x = 0; x < resolution; x++) {
        const nx = (x + 0.5) / resolution,
          ny = (y + 0.5) / resolution,
          nz = (z + 0.5) / resolution;
        const filled = samplingWindows.every(({ view, mask, window }) => {
          let u = nx,
            v = 1 - ny;
          if (view.direction === "right") u = 1 - nz;
          else if (view.direction === "left") u = nz;
          else if (view.direction === "rear") u = 1 - nx;
          else if (view.direction === "top" || view.direction === "plan")
            v = nz;
          const ix = Math.floor(window[0] + u * window[2]);
          const iy = Math.floor(window[1] + v * window[3]);
          return (
            ix >= 0 &&
            iy >= 0 &&
            ix < mask.width &&
            iy < mask.height &&
            mask.solid[iy * mask.width + ix] === 1
          );
        });
        if (filled) {
          const i = x + resolution * (y + resolution * z);
          bytes[i >> 3] |= 1 << i % 8;
          occupied++;
        }
      }
  if (!occupied) throw new Error("noContour");
  part.hull = { resolution, bits: btoa(String.fromCharCode(...bytes)) };
  part.dimensions = dimensions;
  part.position = position;
  part.axisEvidence = evidence;
  return {
    part,
    unit,
    conflicts,
    viewScales,
  };
}
export function hullGeometry(hull: Hull): BufferGeometry {
  const n = hull.resolution,
    bits = decodeHull(hull),
    vertices: number[] = [],
    normals: number[] = [];
  function filled(p: number[]) {
    if (p.some((v) => v < 0 || v >= n)) return false;
    const i = p[0] + n * (p[1] + n * p[2]);
    return !!(bits[i >> 3] & (1 << i % 8));
  }
  for (let z = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const cell = [x, y, z];
        if (!filled(cell)) continue;
        for (let axis = 0; axis < 3; axis++)
          for (const sign of [-1, 1]) {
            const adjacent = [...cell];
            adjacent[axis] += sign;
            if (filled(adjacent)) continue;
            const origin = [...cell];
            if (sign > 0) origin[axis]++;
            const u = (axis + 1) % 3,
              v = (axis + 2) % 3;
            const corners = [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ].map(([du, dv]) => {
              const p = [...origin];
              p[u] += du;
              p[v] += dv;
              return p.map((a) => a / n - 0.5);
            });
            const normal = [0, 0, 0];
            normal[axis] = sign;
            for (const i of sign > 0
              ? [0, 1, 2, 0, 2, 3]
              : [0, 2, 1, 0, 3, 2]) {
              vertices.push(...corners[i]);
              normals.push(...normal);
            }
          }
      }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  g.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return g;
}
