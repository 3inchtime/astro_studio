import { BufferGeometry, Float32BufferAttribute } from "three";
import { bezierSegments as segments, type Surface } from "./surfaceValidation";
import type { Vec3 } from "./types";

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
