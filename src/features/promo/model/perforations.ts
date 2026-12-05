import type { Vec2 } from "./types";

/** Ellipse centre and radii in the same local XY coordinates as the extrusion profile. */
export type ProfileHole = [number, number, number, number];

function interior(x: number, y: number, outline: Vec2[]) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i],
      [bx, by] = outline[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
      inside = !inside;
  }
  return inside;
}

export function validateHoles(holes: ProfileHole[], profile: Vec2[]) {
  if (!Array.isArray(holes) || holes.length > 64)
    throw new Error("invalidPart");
  const polygons: { points: Vec2[]; hole: ProfileHole }[] = [];
  for (const hole of holes) {
    if (
      !Array.isArray(hole) ||
      hole.length !== 4 ||
      !hole.every(Number.isFinite)
    )
      throw new Error("invalidPart");
    const [x, y, rx, ry] = hole;
    if (rx <= 0 || ry <= 0 || !interior(x, y, profile))
      throw new Error("invalidPart");
    // In unit-circle space, an edge touching the circle invalidates the cutout.
    for (let i = 0; i < profile.length; i++) {
      const a = profile[i],
        b = profile[(i + 1) % profile.length];
      const ax = (a[0] - x) / rx,
        ay = (a[1] - y) / ry,
        dx = (b[0] - a[0]) / rx,
        dy = (b[1] - a[1]) / ry;
      const t = Math.max(
        0,
        Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
      );
      if (Math.hypot(ax + t * dx, ay + t * dy) <= 1)
        throw new Error("invalidPart");
    }
    const polygon: Vec2[] = Array.from({ length: 24 }, (_, i) => {
      const angle = (i * Math.PI) / 12;
      return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)];
    });
    for (const { points: other, hole: otherHole } of polygons) {
      if (
        Math.abs(x - otherHole[0]) > rx + otherHole[2] ||
        Math.abs(y - otherHole[1]) > ry + otherHole[3]
      )
        continue;
      // The mesh uses 24 segments. Test separating axes of both convex rings.
      const separated = [polygon, other].some((ring) =>
        ring.some(([ax, ay], i) => {
          const [bx, by] = ring[(i + 1) % ring.length];
          const dot = ([px, py]: Vec2) => px * (ay - by) + py * (bx - ax);
          const lhs = polygon.map(dot),
            rhs = other.map(dot);
          return (
            Math.max(...lhs) < Math.min(...rhs) ||
            Math.max(...rhs) < Math.min(...lhs)
          );
        }),
      );
      if (!separated) throw new Error("invalidPart");
    }
    polygons.push({ points: polygon, hole });
  }
}
