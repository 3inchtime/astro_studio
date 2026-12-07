import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import type { ModelPart } from "./types";

// Each half vault is a triangular patch of a sphere passing through the springing
// point and both ridge ends. Paired patches meet along the longitudinal ridge.
export function sailVault(part: ModelPart) {
  const [w, h, d] = part.dimensions,
    root = new Group();
  const heel = new Vector3(w / 2, -h / 2, -d * 0.28),
    tail = new Vector3(0, -h / 2, -d / 2),
    peak = new Vector3(0, h / 2, d / 2);
  const u = tail.clone().sub(heel),
    v = peak.clone().sub(heel),
    normal = u.clone().cross(v),
    area = normal.lengthSq();
  const circum = heel
    .clone()
    .addScaledVector(v.clone().cross(normal), u.lengthSq() / (2 * area))
    .addScaledVector(normal.clone().cross(u), v.lengthSq() / (2 * area));
  normal.normalize();
  if (normal.x < 0) normal.negate();
  const center = circum.addScaledVector(normal, -Math.max(w, h, d) * 0.95),
    radius = heel.distanceTo(center);
  const direction = (p: Vector3) => p.clone().sub(center).normalize();
  const start = direction(heel),
    end = direction(tail),
    tip = direction(peak);
  const ridgeCenter = center.clone().setX(0);
  const ridgeRadius = peak.distanceTo(ridgeCenter);
  const a = tail.clone().sub(ridgeCenter).normalize(),
    b = peak.clone().sub(ridgeCenter).normalize();
  function arc(a: Vector3, b: Vector3, t: number) {
    const angle = a.angleTo(b);
    return angle < 1e-8
      ? a.clone()
      : a
          .clone()
          .multiplyScalar(Math.sin((1 - t) * angle) / Math.sin(angle))
          .addScaledVector(b, Math.sin(t * angle) / Math.sin(angle));
  }
  function point(s: number, t: number, side: number) {
    const edge =
      t === 0
        ? end
        : t === 1
          ? tip
          : direction(
              arc(a, b, t).multiplyScalar(ridgeRadius).add(ridgeCenter),
            );
    const p = arc(start, edge, s).multiplyScalar(radius).add(center);
    p.x *= side;
    return p;
  }
  const roof: number[] = [],
    colors: number[] = [],
    glass: number[] = [],
    bars: number[] = [],
    trim: number[] = [];
  function tri(out: number[], a: Vector3, b: Vector3, c: Vector3) {
    if (Math.min(a.distanceToSquared(b), a.distanceToSquared(c), b.distanceToSquared(c)) < (Math.min(w,h,d)*1e-10)**2) return;
    out.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  }
  function quad(out: number[], a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
    tri(out, a, b, c);
    tri(out, a, c, d);
  }
  function foot(p: Vector3) {
    return new Vector3(p.x, -h / 2, p.z - (p.y + h / 2) * 0.43);
  }
  const bands = 24,
    rows = 22,
    tile = new Color(part.color);
  for (const side of [-1, 1]) {
    for (let j = 0; j < bands; j++)
      for (let i = 0; i < rows; i++) {
        const s = i / rows,
          S = (i + 1) / rows,
          t = j / bands,
          T = (j + 1) / bands;
        const p = point(s, t, side),
          q = point(S, t, side),
          r = point(S, T, side),
          k = point(s, T, side);
        const old = roof.length;
        tri(roof, p, q, r);
        if (i) tri(roof, p, r, k);
        const tone = 1 - (j % 2) * 0.035 - ((i + j * 3) % 7) * 0.002;
        for (let n = old; n < roof.length; n += 3)
          colors.push(tile.r * tone, tile.g * tone, tile.b * tone);
        if (i) {
          const f = point(s, t + 0.00085, side),
            g = point(S, t + 0.00085, side);
          quad(trim, p, q, g, f);
        }
      }
    for (let i = 0; i < rows; i++) {
      const p = point(i / rows, 1, side),
        q = point((i + 1) / rows, 1, side),
        l = foot(p),
        r = foot(q);
      if (i) tri(glass, p, l, r);
      tri(glass, p, r, q);
      const k = q.clone().lerp(p, 0.075),
        m = foot(k);
      quad(bars, q, r, m, k);
      for (let j = 1; j < 5; j++) {
        const t = j / 5;
        quad(
          bars,
          p.clone().lerp(l, t),
          q.clone().lerp(r, t),
          q.clone().lerp(r, t + 0.009),
          p.clone().lerp(l, t + 0.009),
        );
      }
      const fascia = (v:Vector3) => v.clone().setY(Math.max(-h/2,v.y-.009*h));
      quad(trim,p,q,fascia(q),fascia(p));
    }
  }
  function mesh(
    name: string,
    verts: number[],
    color: string,
    metalness: number,
    roughness: number,
  ) {
    const geom = new BufferGeometry();
    geom.setAttribute("position", new Float32BufferAttribute(verts, 3));
    if (verts === roof)
      geom.setAttribute("color", new Float32BufferAttribute(colors, 3));
    geom.computeVertexNormals();
    const m = new Mesh(
      geom,
      new MeshStandardMaterial({
        color,
        metalness,
        roughness,
        side: DoubleSide,
        vertexColors: verts === roof,
        opacity: verts === roof ? part.opacity ?? 1 : 1,
        transparent: verts === roof && (part.opacity ?? 1) < 1,
        polygonOffset: verts === bars || verts === trim,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    m.name = name;
    m.userData.partId = part.id;
    root.add(m);
  }
  mesh(
    "Ceramic shell",
    roof,
    "#ffffff",
    part.metalness ?? 0.035,
    part.roughness ?? 0.36,
  );
  mesh("Glazed end", glass, "#35454b", 0.38, 0.2);
  mesh("Bronze mullions", bars, "#867666", 0.35, 0.39);
  mesh("Rib seams and fascia", trim, "#c4bfb0", 0.05, 0.6);
  return root;
}
