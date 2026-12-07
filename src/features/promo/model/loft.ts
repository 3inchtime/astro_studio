import type { Vec2 } from "./types";

export interface LoftSection {
  id: string;
  z: number;
  profile: Vec2[];
}

export interface Loft {
  sections: LoftSection[];
  mirrorX?: boolean;
  crease?: boolean;
}

export const MAX_LOFT_SECTIONS = 24;
export const MAX_LOFT_VERTICES = 64;
const EPSILON = 1e-9;

function inRange(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= 0.5
  );
}

function cross(a: Vec2, b: Vec2, c: Vec2) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function intersects(a: Vec2, b: Vec2, c: Vec2, d: Vec2) {
  const sameSide = (x: number, y: number) =>
    (x > EPSILON && y > EPSILON) || (x < -EPSILON && y < -EPSILON);
  for (const axis of [0, 1]) {
    if (
      Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) - EPSILON ||
      Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis]) - EPSILON
    )
      return false;
  }
  return (
    !sameSide(cross(a, b, c), cross(a, b, d)) &&
    !sameSide(cross(c, d, a), cross(c, d, b))
  );
}

/** Rings are implicitly closed, counterclockwise from +Z, with the same corresponding vertices. */
function validRing(ring: Vec2[]) {
  if (
    ring.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(inRange))
  )
    return false;
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) return false;
    area += a[0] * b[1] - a[1] * b[0];
    for (let j = i + 2; j < ring.length; j++) {
      if (i === 0 && j === ring.length - 1) continue;
      if (intersects(a, b, ring[j], ring[(j + 1) % ring.length])) return false;
    }
  }
  return area > EPSILON;
}

type Trajectory = { lower: Vec2; upper: Vec2 };

/** Horizontal slices of a side triangle are parallel line segments.
 * A nonincident vertex crossing one of them means the side strips touch or fold through one another.
 */
function stripsCross(lower: Vec2[], upper: Vec2[]) {
  const vertices: Trajectory[] = [];
  for (let i = 0; i < lower.length; i++) {
    vertices.push(
      { lower: lower[i], upper: upper[i] },
      { lower: lower[i], upper: upper[(i + 1) % upper.length] },
    );
  }
  return vertices.some((a, index) => {
    const b = vertices[(index + 1) % vertices.length];
    const end = index % 2 === 0 ? "upper" : "lower";
    const dx = b[end][0] - a[end][0],
      dy = b[end][1] - a[end][1];
    const xAxis = Math.abs(dx) >= Math.abs(dy);
    const axis = xAxis ? 0 : 1,
      sign = Math.sign(xAxis ? dx : dy);
    const minX = Math.min(a.lower[0], b.lower[0], a.upper[0], b.upper[0]);
    const maxX = Math.max(a.lower[0], b.lower[0], a.upper[0], b.upper[0]);
    const minY = Math.min(a.lower[1], b.lower[1], a.upper[1], b.upper[1]);
    const maxY = Math.max(a.lower[1], b.lower[1], a.upper[1], b.upper[1]);
    for (const p of vertices) {
      if (
        p === a ||
        p === b ||
        Math.max(p.lower[0], p.upper[0]) < minX ||
        Math.min(p.lower[0], p.upper[0]) > maxX ||
        Math.max(p.lower[1], p.upper[1]) < minY ||
        Math.min(p.lower[1], p.upper[1]) > maxY
      )
        continue;
      const lo =
        dx * (p.lower[1] - a.lower[1]) - dy * (p.lower[0] - a.lower[0]);
      const hi =
        dx * (p.upper[1] - a.upper[1]) - dy * (p.upper[0] - a.upper[0]);
      // On the open Z interval, the signed distance to the line is affine.
      let first = 1e-8,
        last = 1 - 1e-8;
      if (Math.abs(lo) > 1e-14 || Math.abs(hi) > 1e-14) {
        if (lo === hi) continue;
        const t = lo / (lo - hi);
        if (t < first || t > last) continue;
        first = last = t;
      }
      // Clip the contact interval against both endpoints of the moving edge.
      for (const [from, to] of [
        [a, p],
        [p, b],
      ]) {
        const u = sign * (to.lower[axis] - from.lower[axis]);
        const v = sign * (to.upper[axis] - from.upper[axis]);
        if (u < 0 && v < 0) {
          last = -1;
          break;
        }
        if (u < 0) first = Math.max(first, u / (u - v));
        if (v < 0) last = Math.min(last, u / (u - v));
      }
      if (first <= last) return true;
    }
    return false;
  });
}

export function validateLoft(loft: Loft | undefined) {
  if (
    !loft ||
    !Array.isArray(loft.sections) ||
    loft.sections.length < 2 ||
    loft.sections.length > MAX_LOFT_SECTIONS ||
    [loft.crease, loft.mirrorX].some(
      (v) => v !== undefined && typeof v !== "boolean",
    )
  )
    throw new Error("invalidPart");
  const count = loft.sections[0]?.profile?.length;
  if (!Number.isInteger(count) || count < 3 || count > MAX_LOFT_VERTICES)
    throw new Error("invalidPart");
  const ids = new Set<string>();
  let previous: LoftSection | undefined;
  for (const section of loft.sections) {
    if (
      !section ||
      typeof section.id !== "string" ||
      !section.id.trim() ||
      section.id.length > 128 ||
      ids.has(section.id) ||
      !inRange(section.z) ||
      (previous && section.z - previous.z < 1e-6) ||
      !Array.isArray(section.profile) ||
      section.profile.length !== count ||
      !validRing(section.profile)
    )
      throw new Error("invalidPart");
    ids.add(section.id);
    if (previous && stripsCross(previous.profile, section.profile))
      throw new Error("invalidPart");
    previous = section;
  }
  return 2 * count * (loft.sections.length - 1) + 2 * (count - 2);
}

export function newLoft(): Loft {
  const profile: Vec2[] = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  return {
    sections: [
      { id: crypto.randomUUID(), z: -0.5, profile },
      {
        id: crypto.randomUUID(),
        z: 0.5,
        profile: profile.map(([x, y]) => [x * 0.6, y * 0.6]),
      },
    ],
  };
}
