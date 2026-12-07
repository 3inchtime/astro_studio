import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import type { Vec3 } from "./types";

export type Surface =
  | {
      type: "triangles";
      points: Vec3[];
      faces: [number, number, number][];
      flat?: boolean;
    }
  | { type: "bezier"; points: Vec3[] };

const segments = 16;
export function surfaceTriangles(surface: Surface | undefined) {
  if (
    !surface ||
    !Array.isArray(surface.points) ||
    !surface.points.length ||
    surface.points.length > 4096
  )
    throw new Error("invalidPart");
  for (const p of surface.points)
    if (
      !Array.isArray(p) ||
      p.length !== 3 ||
      !p.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.5)
    )
      throw new Error("invalidPart");
  if (surface.type === "bezier") {
    if (surface.points.length !== 16) throw new Error("invalidPart");
    const origin = new Vector3(...surface.points[0]);
    const offsets = surface.points.map((point) =>
      new Vector3(...point).sub(origin),
    );
    const longest = offsets.reduce((a, b) =>
      a.lengthSq() >= b.lengthSq() ? a : b,
    );
    if (
      !offsets.some(
        (v) => new Vector3().crossVectors(longest, v).length() >= 1e-12,
      )
    )
      throw new Error("invalidPart");
    return 2 * segments * segments;
  }
  if (
    surface.type !== "triangles" ||
    !Array.isArray(surface.faces) ||
    !surface.faces.length ||
    surface.faces.length > 8192 ||
    (surface.flat !== undefined && typeof surface.flat !== "boolean")
  )
    throw new Error("invalidPart");
  for (const face of surface.faces) {
    if (
      !Array.isArray(face) ||
      face.length !== 3 ||
      !face.every(
        (i) => Number.isInteger(i) && i >= 0 && i < surface.points.length,
      )
    )
      throw new Error("invalidPart");
    const [a, b, c] = face.map((i) => surface.points[i]);
    const u = b.map((x, i) => x - a[i]),
      v = c.map((x, i) => x - a[i]);
    if (
      Math.hypot(
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ) < 1e-12
    )
      throw new Error("invalidPart");
  }
  return surface.faces.length;
}
function basis(t: number) {
  const s = 1 - t;
  return [s ** 3, 3 * t * s * s, 3 * t * t * s, t ** 3];
}
export function surfaceGeometry(surface: Surface, dimensions: Vec3) {
  let positions: number[] = [],
    indices: number[] = [];
  if (surface.type === "triangles") {
    positions = surface.points.flat();
    indices = surface.faces.flat();
  } else {
    for (let y = 0; y <= segments; y++)
      for (let x = 0; x <= segments; x++) {
        const u = basis(x / segments),
          v = basis(y / segments),
          point = [0, 0, 0];
        for (let j = 0; j < 4; j++)
          for (let i = 0; i < 4; i++)
            for (let k = 0; k < 3; k++)
              point[k] += surface.points[j * 4 + i][k] * v[j] * u[i];
        positions.push(...point);
        if (x < segments && y < segments) {
          const a = y * (segments + 1) + x,
            b = a + segments + 1;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
  }
  let geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.scale(...dimensions);
  if (surface.type === "triangles" && surface.flat) {
    const flat = geometry.toNonIndexed();
    geometry.dispose();
    geometry = flat;
  }
  geometry.computeVertexNormals();
  return geometry;
}
