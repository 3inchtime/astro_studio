import { Box3, Mesh, Ray, Triangle, Vector3 } from "three";

/** Triangle bounds prune the search. Witness points always come from the mesh. */
interface Face extends Triangle {
  bounds: Box3;
}
interface Node {
  bounds: Box3;
  children?: [Node, Node];
  faces?: Face[];
}

function tree(faces: Face[]): Node {
  const bounds = new Box3();
  for (const face of faces) bounds.union(face.bounds);
  if (faces.length <= 12) return { bounds, faces };
  const size = bounds.getSize(new Vector3());
  const axis =
    size.x >= size.y && size.x >= size.z ? "x" : size.y >= size.z ? "y" : "z";
  faces.sort(
    (a, b) =>
      a.bounds.min[axis] +
      a.bounds.max[axis] -
      b.bounds.min[axis] -
      b.bounds.max[axis],
  );
  const mid = Math.floor(faces.length / 2);
  return {
    bounds,
    children: [tree(faces.slice(0, mid)), tree(faces.slice(mid))],
  };
}

export function contactSurface(mesh: Mesh) {
  const positions = mesh.geometry.getAttribute("position");
  const vertices = Array.from({ length: positions.count }, (_, i) =>
    new Vector3()
      .fromBufferAttribute(positions, i)
      .applyMatrix4(mesh.matrixWorld),
  );
  const index = mesh.geometry.index;
  const vertex = (i: number) => vertices[index ? index.getX(i) : i];
  const faces: Face[] = [];
  for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
    const triangle = new Triangle(vertex(i), vertex(i + 1), vertex(i + 2));
    if (!triangle.getArea()) continue;
    faces.push(
      Object.assign(triangle, {
        bounds: new Box3().setFromPoints([triangle.a, triangle.b, triangle.c]),
      }),
    );
  }
  return tree(faces);
}

export function boundsDistanceSquared(a: Box3, b: Box3) {
  const x = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const y = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  const z = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return x * x + y * y + z * z;
}

const clamp = (t: number) => Math.max(0, Math.min(1, t));

/** Closest points on finite segments, including parallel and zero-length edges. */
function closestEdges(
  a: Vector3,
  b: Vector3,
  c: Vector3,
  d: Vector3,
  p: Vector3,
  q: Vector3,
) {
  const u = p.subVectors(b, a),
    v = q.subVectors(d, c);
  const aa = u.lengthSq(),
    bb = v.lengthSq(),
    ab = u.dot(v);
  const x = a.x - c.x,
    y = a.y - c.y,
    z = a.z - c.z;
  const au = u.x * x + u.y * y + u.z * z,
    bv = v.x * x + v.y * y + v.z * z;
  const denom = aa * bb - ab * ab;
  let s =
    denom > Number.EPSILON * aa * bb ? clamp((ab * bv - bb * au) / denom) : 0;
  const t = bb ? clamp((ab * s + bv) / bb) : 0;
  s = aa ? clamp((ab * t - au) / aa) : 0;
  p.multiplyScalar(s).add(a);
  q.multiplyScalar(t).add(c);
}

function inside(surface: Node, point: Vector3) {
  if (!surface.bounds.containsPoint(point)) return false;
  // Count distinct forward surface crossings so a shared diagonal counts once.
  const ray = new Ray(point, new Vector3(0.713, 0.527, 0.463).normalize());
  const hits: number[] = [],
    hit = new Vector3();
  function visit(n: Node) {
    if (!ray.intersectsBox(n.bounds)) return;
    if (n.children) n.children.forEach(visit);
    for (const f of n.faces ?? []) {
      if (ray.intersectTriangle(f.a, f.b, f.c, false, hit))
        hits.push(point.distanceTo(hit));
    }
  }
  visit(surface);
  hits.sort((a, b) => a - b);
  const epsilon = surface.bounds.getSize(hit).length() * 1e-10;
  return (
    hits.filter((t, i) => i === 0 || t - hits[i - 1] > epsilon).length % 2 === 1
  );
}

export function surfaceGap(source: Node, destination: Node) {
  let best = Infinity;
  const point = new Vector3(),
    target = new Vector3();
  const p = new Vector3(),
    q = new Vector3(),
    ray = new Ray();
  function consider(a: Vector3, b: Vector3) {
    const distance = a.distanceToSquared(b);
    if (distance >= best) return;
    best = distance;
    point.copy(a);
    target.copy(b);
  }
  function edgeHits(a: Vector3, b: Vector3, f: Triangle) {
    ray.origin.copy(a);
    ray.direction.subVectors(b, a);
    const length = ray.direction.length();
    if (!length) return false;
    ray.direction.divideScalar(length);
    return (
      !!ray.intersectTriangle(f.a, f.b, f.c, false, p) &&
      p.distanceToSquared(a) <= length * length
    );
  }
  function measure(a: Face, b: Face) {
    if (boundsDistanceSquared(a.bounds, b.bounds) >= best) return;
    const av = [a.a, a.b, a.c],
      bv = [b.a, b.b, b.c];
    if (a.bounds.intersectsBox(b.bounds)) {
      for (let i = 0; i < 3; i++) {
        if (
          edgeHits(av[i], av[(i + 1) % 3], b) ||
          edgeHits(bv[i], bv[(i + 1) % 3], a)
        ) {
          consider(p, p);
          return;
        }
      }
    }
    for (let i = 0; i < 3; i++) {
      consider(av[i], b.closestPointToPoint(av[i], q));
      consider(a.closestPointToPoint(bv[i], p), bv[i]);
      for (let j = 0; j < 3; j++) {
        closestEdges(av[i], av[(i + 1) % 3], bv[j], bv[(j + 1) % 3], p, q);
        consider(p, q);
      }
    }
  }
  function visit(a: Node, b: Node) {
    if (boundsDistanceSquared(a.bounds, b.bounds) >= best) return;
    if (!a.children && !b.children) {
      for (const fa of a.faces!)
        for (const fb of b.faces!) {
          measure(fa, fb);
          if (best === 0) return;
        }
      return;
    }
    const sizeA = a.bounds.getSize(p).lengthSq(),
      sizeB = b.bounds.getSize(q).lengthSq();
    const pairs =
      a.children && (!b.children || sizeA >= sizeB)
        ? a.children.map((child) => [child, b])
        : b.children!.map((child) => [a, child]);
    pairs.sort(
      ([x, y], [u, v]) =>
        boundsDistanceSquared(x.bounds, y.bounds) -
        boundsDistanceSquared(u.bounds, v.bounds),
    );
    for (const [x, y] of pairs) visit(x, y);
  }
  visit(source, destination);
  // Entirely enclosed parts have no air gap even when their boundaries are disjoint.
  if (best > 0 && Number.isFinite(best)) {
    if (inside(destination, point)) consider(point, point);
    else if (inside(source, target)) consider(target, target);
  }
  return { distance: Math.sqrt(best), point, target };
}
