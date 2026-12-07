import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  SRGBColorSpace,
} from "three";
import {
  decodeHullBits,
  mixedCell,
  reliefDepth,
  surfaceSamples,
  type Hull,
} from "./surfaceHull";

/** Surface nets use one shared vertex in each mixed cell of the sample lattice.
 * Incident cells around every crossing edge form an outward facing quadrilateral. */
export function surfaceHullGeometry(
  hull: Hull,
  dimensions: [number, number, number],
) {
  const n = hull.resolution,
    bytes = decodeHullBits(hull);
  const grid = n + 2,
    plane = grid * grid;
  const samples = surfaceSamples(n, bytes);
  const cellVertex = new Int32Array(samples.length);
  const vertices: number[] = [],
    quads: number[] = [];
  const offset = [1, grid, plane];
  for (let z = 0; z <= n; z++)
    for (let y = 0; y <= n; y++)
      for (let x = 0; x <= n; x++) {
        const origin = x + grid * y + plane * z;
        const first = samples[origin];
        if (!mixedCell(samples, origin, grid, plane)) continue;
        const center = [0, 0, 0];
        let crossings = 0;
        for (let axis = 0; axis < 3; axis++) {
          const b = (axis + 1) % 3,
            c = (axis + 2) % 3;
          for (let j = 0; j <= 1; j++)
            for (let k = 0; k <= 1; k++) {
              const edge = origin + j * offset[b] + k * offset[c];
              if (samples[edge] === samples[edge + offset[axis]]) continue;
              center[axis] += 0.5;
              center[b] += j;
              center[c] += k;
              crossings++;
            }
        }
        const id = vertices.length / 3;
        cellVertex[origin] = id;
        for (const [axis, c] of [x, y, z].entries())
          vertices.push((c - 0.5 + center[axis] / crossings) / n - 0.5);
        for (let axis = 0; axis < 3; axis++) {
          if (first === samples[origin + offset[axis]]) continue;
          const b = offset[(axis + 1) % 3],
            c = offset[(axis + 2) % 3];
          const neighborB = cellVertex[origin - b],
            opposite = cellVertex[origin - b - c],
            neighborC = cellVertex[origin - c];
          if (first) quads.push(id, neighborB, opposite, neighborC);
          else quads.push(id, neighborC, opposite, neighborB);
        }
      }
  // Relax along quad edges only, avoiding a directional bias from triangulation.
  const degree = new Uint16Array(vertices.length / 3);
  for (const v of quads) degree[v] += 2;
  const sum = new Float32Array(vertices.length);
  for (let pass = 0; pass < 8; pass++) {
    sum.fill(0);
    for (let q = 0; q < quads.length; q += 4)
      for (let j = 0; j < 4; j++) {
        const a = quads[q + j] * 3,
          b = quads[q + ((j + 1) % 4)] * 3;
        for (let k = 0; k < 3; k++) {
          sum[a + k] += vertices[b + k];
          sum[b + k] += vertices[a + k];
        }
      }
    for (let i = 0; i < vertices.length; i++)
      vertices[i] += 0.5 * (sum[i] / degree[Math.floor(i / 3)] - vertices[i]);
  }
  const indices: number[] = [];
  for (let i = 0; i < quads.length; i += 4) {
    const a = quads[i],
      b = quads[i + 1],
      c = quads[i + 2],
      d = quads[i + 3];
    indices.push(a, b, c, a, c, d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.scale(...dimensions);
  if (hull.relief) {
    const offsets = atob(hull.relief),
      range = reliefDepth(dimensions, n);
    const position = geometry.getAttribute("position"),
      normal = geometry.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      const offset = (-offsets.charCodeAt(i) * range) / 255;
      position.setXYZ(
        i,
        position.getX(i) + offset * normal.getX(i),
        position.getY(i) + offset * normal.getY(i),
        position.getZ(i) + offset * normal.getZ(i),
      );
    }
    geometry.computeVertexNormals();
  }
  if (hull.colors) {
    const bytes = atob(hull.colors),
      linear = new Float32Array(bytes.length);
    const color = new Color();
    for (let i = 0; i < bytes.length; i += 3) {
      color.setRGB(
        bytes.charCodeAt(i) / 255,
        bytes.charCodeAt(i + 1) / 255,
        bytes.charCodeAt(i + 2) / 255,
        SRGBColorSpace,
      );
      color.toArray(linear, i);
    }
    geometry.setAttribute("color", new Float32BufferAttribute(linear, 3));
  }
  return geometry;
}
