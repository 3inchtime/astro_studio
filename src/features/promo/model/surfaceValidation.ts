import type { Vec3 } from "./types";

export type Surface =
  | {
      type: "triangles";
      points: Vec3[];
      faces: [number, number, number][];
      flat?: boolean;
    }
  | { type: "bezier"; points: Vec3[] };

export const bezierSegments = 16;

function offset(point: Vec3, origin: Vec3): Vec3 {
  return [point[0] - origin[0], point[1] - origin[1], point[2] - origin[2]];
}

function lengthSquared([x, y, z]: Vec3) {
  return x * x + y * y + z * z;
}

function nonCollinear(u: Vec3, v: Vec3) {
  return Math.hypot(
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ) >= 1e-12;
}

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
    const offsets = surface.points.map(point => offset(point, surface.points[0]));
    const longest = offsets.reduce((a, b) => lengthSquared(a) >= lengthSquared(b) ? a : b);
    if (!offsets.some(v => nonCollinear(longest, v))) throw new Error("invalidPart");
    return 2 * bezierSegments * bezierSegments;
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
    if (!nonCollinear(offset(b, a), offset(c, a))) throw new Error("invalidPart");
  }
  return surface.faces.length;
}
