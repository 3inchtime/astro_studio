import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import type { ModelPart } from "./types";

// Samples on adjacent offset loops correspond. The rounded rectangle uses straight
// wall bays and concentric corner arcs, so the wing retains its depth through turns.
export function courtyardGeometry(part: ModelPart) {
  const { plan, floors, wingDepth } = part.courtyard!,
    [w, h, d] = part.dimensions;
  const count = 192,
    floor = h / floors,
    group = new Group();
  const radius = Math.max(Math.min(w, d) * 0.12, wingDepth * 1.08);
  function point(i: number, inset: number, y: number) {
    i = ((i % count) + count) % count;
    if (plan === "circle") {
      const a = (i / count) * 2 * Math.PI;
      return new Vector3(
        (w / 2 - inset) * Math.cos(a),
        y,
        (d / 2 - inset) * Math.sin(a),
      );
    }
    const q = Math.floor(i / 48),
      k = i % 48,
      a = (q * Math.PI) / 2;
    const centers = [
      [w / 2 - radius, d / 2 - radius],
      [-w / 2 + radius, d / 2 - radius],
      [-w / 2 + radius, -d / 2 + radius],
      [w / 2 - radius, -d / 2 + radius],
    ];
    const [x, z] = centers[q],
      r = radius - inset;
    if (k < 16) {
      const t = a + (Math.PI * k) / 32;
      return new Vector3(x + r * Math.cos(t), y, z + r * Math.sin(t));
    }
    const [nx, nz] = centers[(q + 1) % 4],
      t = (k - 16) / 32;
    return new Vector3(
      x + (nx - x) * t - r * Math.sin(a),
      y,
      z + (nz - z) * t + r * Math.cos(a),
    );
  }
  const glass: number[] = [],
    slabs: number[] = [],
    frames: number[] = [],
    solar: number[] = [];
  function quad(out: number[], a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
    for (const v of [a, b, c, a, c, d]) out.push(v.x, v.y, v.z);
  }
  function strip(
    out: number[],
    a: number,
    b: number,
    y: number,
    v: number,
    i: number,
  ) {
    quad(
      out,
      point(i, a, y),
      point(i + 1, a, y),
      point(i + 1, b, v),
      point(i, b, v),
    );
  }
  const sill = floor * 0.085,
    overhang = Math.min(wingDepth * 0.045, floor * 0.55);
  for (let i = 0; i < count; i++) {
    for (let level = 0; level <= floors; level++) {
      const y = -h / 2 + floor * level,
        bottom = level === 0 ? y : y - sill,
        top = level === 0 ? y + sill : y;
      strip(slabs, 0, wingDepth, top, top, i);
      strip(slabs, wingDepth, 0, bottom, bottom, i);
      for (const side of [0, wingDepth])
        strip(slabs, side, side, bottom, top, i);
      if (level === floors) continue;
      for (const inset of [overhang, wingDepth - overhang]) {
        const low = level === 0 ? top : y,
          high = y + floor - sill;
        strip(glass, inset, inset, low, high, i);
        const p = point(i, inset, low),
          n = point(i + 1, inset, low);
        const edge = p.clone().lerp(n, 0.045);
        quad(frames, p, edge, edge.clone().setY(high), p.clone().setY(high));
      }
    }
    // Six photovoltaic rows leave a roof access lane and transverse service gaps.
    for (let row = 0; row < 6; row++) {
      if (i % 24 === 0) continue;
      const y = h / 2 + floor * 0.008,
        a = wingDepth * (0.08 + row * 0.14),
        b = a + wingDepth * 0.128;
      const p = point(i, a, y),
        q = point(i + 1, a, y),
        u = point(i, b, y),
        v = point(i + 1, b, y);
      quad(
        solar,
        p.clone().lerp(q, 0.03),
        q,
        u.clone().lerp(v, 1),
        u.clone().lerp(v, 0.03),
      );
    }
  }
  function mesh(
    name: string,
    data: number[],
    color: string,
    roughness: number,
    metalness: number,
    opacity = 1,
  ) {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(data, 3));
    g.computeVertexNormals();
    const m = new Mesh(
      g,
      new MeshStandardMaterial({
        color,
        roughness,
        metalness,
        opacity,
        transparent: opacity < 1,
        side: DoubleSide,
      }),
    );
    m.name = name;
    m.userData.partId = part.id;
    group.add(m);
  }
  mesh(
    "Curtain walls",
    glass,
    part.color,
    part.roughness ?? 0.14,
    part.metalness ?? 0.1,
    part.opacity ?? 1,
  );
  mesh("Floor plates and sunshades", slabs, "#e2e1d9", 0.62, 0.08);
  mesh("Facade mullions", frames, "#647477", 0.45, 0.4);
  mesh("Roof photovoltaics", solar, "#283847", 0.43, 0.24);
  return group;
}
