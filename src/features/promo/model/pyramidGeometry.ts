import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import type { Vec3 } from "./types";

/** Each face shares its triangle corners with the two families of diagonal mullions. */
export function pyramidGeometry([w, h, d]: Vec3, frame: boolean) {
  const top = new Vector3(0, h / 2, 0);
  const corners = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].map(([x, z]) => new Vector3((x * w) / 2, -h / 2, (z * d) / 2));
  const vertices: number[] = [];
  const tri = (a: Vector3, b: Vector3, c: Vector3) =>
    vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  const width = Math.min(w, d, h) * 0.005;
  for (let i = 0; i < 4; i++) {
    const a = corners[i],
      b = corners[(i + 1) % 4];
    if (!frame) {
      tri(a, b, top);
      continue;
    }
    const normal = b.clone().sub(a).cross(top.clone().sub(a)).normalize();
    function strip(start: Vector3, end: Vector3) {
      const along = end.clone().sub(start);
      const side = normal
        .clone()
        .cross(along)
        .normalize()
        .multiplyScalar(width / 2);
      const offset = normal.clone().multiplyScalar(width / 3);
      const p = start.clone().add(offset),
        q = end.clone().add(offset);
      const l = p.clone().sub(side),
        r = p.clone().add(side),
        u = q.clone().sub(side),
        v = q.clone().add(side);
      tri(l, u, v);
      tri(l, v, r);
    }
    strip(a, b);
    for (let j = 0; j < 16; j++) {
      const t = j / 16;
      strip(a.clone().lerp(b, t), top.clone().lerp(b, t));
      strip(b.clone().lerp(a, t), top.clone().lerp(a, t));
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}
