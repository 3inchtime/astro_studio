import {
  BufferGeometry,
  Float32BufferAttribute,
  ShapeUtils,
  Vector2,
} from "three";
import type { Loft } from "./loft";
import type { Vec3 } from "./types";

/** Cap vertices are separate so a smooth side always meets a flat end face. */
export function loftGeometry(loft: Loft, [width, height, depth]: Vec3) {
  const { sections } = loft;
  const count = sections[0].profile.length;
  const positions: number[] = [],
    indices: number[] = [];
  function triangle(a: number, b: number, c: number) {
    if (loft.mirrorX) indices.push(a, c, b);
    else indices.push(a, b, c);
  }
  function ring(section: Loft["sections"][number]) {
    const start = positions.length / 3;
    for (const [x, y] of section.profile)
      positions.push(
        x * width * (loft.mirrorX ? -1 : 1),
        y * height,
        section.z * depth,
      );
    return start;
  }
  sections.forEach((section, index) => {
    const upper = ring(section);
    if (!index) return;
    const lower = upper - count;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      triangle(lower + i, lower + j, upper + j);
      triangle(lower + i, upper + j, upper + i);
    }
  });
  for (const end of [0, sections.length - 1]) {
    const section = sections[end],
      start = ring(section);
    const faces = ShapeUtils.triangulateShape(
      section.profile.map(([x, y]) => new Vector2(x, y)),
      [],
    );
    for (const [a, b, c] of faces)
      triangle(start + a, start + (end ? b : c), start + (end ? c : b));
  }
  const indexed = new BufferGeometry();
  indexed.setAttribute("position", new Float32BufferAttribute(positions, 3));
  indexed.setIndex(indices);
  const geometry = loft.crease ? indexed.toNonIndexed() : indexed;
  if (geometry !== indexed) indexed.dispose();
  geometry.computeVertexNormals();
  return geometry;
}
