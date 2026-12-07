import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  Curve,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  LineCurve3,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Path,
  QuadraticBezierCurve3,
  Shape,
  Texture,
  Vector2,
  Vector3,
} from "three";
import type { Material } from "three";
import {
  DEFAULT_PART_FINISH,
  TUBE_SIDES,
  tubeSweepSteps,
  validateParts,
  type ModelDraft,
  type ModelPart,
} from "./types";
import {surfaceGeometry} from "./freeform";
import {sailVault} from "./sailVault";
import {courtyardGeometry} from "./courtyardGeometry";
import { pyramidGeometry } from "./pyramidGeometry";
import { loftGeometry } from "./loftGeometry";
import { surfaceHullGeometry } from "./surfaceHullGeometry";
import { hullGeometry } from "./silhouette";
// Give each bend the same sampling budget even when it follows a very long straight rail.
class TubeCenterline extends Curve<Vector3> {
  constructor(readonly pieces: Curve<Vector3>[]) {
    super();
  }
  private sample(
    t: number,
    target: Vector3,
    method: "getPoint" | "getTangent",
  ) {
    const offset = t * this.pieces.length;
    const index = Math.min(Math.floor(offset), this.pieces.length - 1);
    return this.pieces[index][method](offset - index, target);
  }
  override getPointAt(t: number, target = new Vector3()) {
    return this.sample(t, target, "getPoint");
  }
  override getTangentAt(t: number, target = new Vector3()) {
    return this.sample(t, target, "getTangent");
  }
}

/** Round the centerline corners in draft units, then sweep a circular section along it. */
function tubeGeometry(
  tube: NonNullable<ModelPart["tube"]>,
  dimensions: ModelPart["dimensions"],
) {
  const spans = new Vector3(...dimensions);
  const points = tube.path.map((p) => new Vector3(...p).multiply(spans));
  const pieces: Curve<Vector3>[] = [];
  let start = points[0];
  for (let i = 1; i < points.length - 1; ++i) {
    const corner = points[i];
    const incoming = points[i - 1].clone().sub(corner);
    const outgoing = points[i + 1].clone().sub(corner);
    const setback = Math.min(
      incoming.length() * 0.25,
      outgoing.length() * 0.25,
      tube.diameter * 1.5,
    );
    const before = corner
      .clone()
      .addScaledVector(incoming.normalize(), setback);
    const after = corner.clone().addScaledVector(outgoing.normalize(), setback);
    pieces.push(new LineCurve3(start, before));
    pieces.push(new QuadraticBezierCurve3(before, corner, after));
    start = after;
  }
  pieces.push(new LineCurve3(start, points[points.length - 1]));
  const circle = new Shape();
  circle.absarc(0, 0, tube.diameter / 2, 0, Math.PI * 2, false);
  return new ExtrudeGeometry(circle, {
    extrudePath: new TubeCenterline(pieces),
    bevelEnabled: false,
    steps: tubeSweepSteps(points.length),
    curveSegments: TUBE_SIDES / 2,
  });
}
function primitive(part: ModelPart): BufferGeometry {
  let geometry: BufferGeometry;
  switch (part.kind) {
    case "surface": return surfaceGeometry(part.surface!,part.dimensions);
    case "sailVault":
    case "courtyard": throw new Error("invalidPart"); // Built as a multi-material assembly below.
    case "pyramid": return pyramidGeometry(part.dimensions,false);
    case "loft":
      return loftGeometry(part.loft!, part.dimensions);
    case "tube":
      return tubeGeometry(part.tube!, part.dimensions);
    case "hull":
      if (part.hull?.surfaceVersion === 1)
        return surfaceHullGeometry(part.hull, part.dimensions);
      geometry = hullGeometry(part.hull!);
      break;
    case "box":
      geometry = new BoxGeometry(1, 1, 1);
      break;
    case "cylinder":
      geometry = new CylinderGeometry(0.5, 0.5, 1, 48);
      break;
    case "extrude": {
      const path = new Shape(part.profile.map(([x, y]) => new Vector2(x, y)));
      for (const [x, y, rx, ry] of part.holes ?? []) {
        const hole = new Path();
        hole.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, 0);
        path.holes.push(hole);
      }
      geometry = new ExtrudeGeometry(path, {
        depth: 1,
        bevelEnabled: false,
        curveSegments: 12,
      });
      break;
    }
    case "lathe":
      geometry = new LatheGeometry(
        part.profile.map(([r, y]) => new Vector2(r, y)),
        64,
      );
      break;
  }
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new Vector3());
  geometry.center();
  geometry.scale(
    ...(part.dimensions.map(
      (n, i) => n / Math.max(size.getComponent(i), 1e-9),
    ) as [number, number, number]),
  );
  return geometry;
}
/** Legacy procedural models retain their original direct lighting. */
export function usesStudioEnvironment(draft: ModelDraft, content: Object3D) {
  if (draft.program) return true;
  return draft.source
    ? content.userData.astroStudioModel?.studioEnvironment !== false
    : draft.parts.some(
        (part) => part.metalness !== undefined && part.metalness > 0,
      );
}

export function buildGeometry(parts: ModelPart[]) {
  validateParts(parts);
  const root = new Group();
  const groups = new Map(parts.map((p) => [p.id, new Group()]));
  for (const part of parts) {
    const group = groups.get(part.id)!;
    group.name = part.id;
    group.position.fromArray(part.position);
    group.rotation.set(
      ...(part.rotation.map(MathUtils.degToRad) as [number, number, number]),
    );
    if(part.kind==="courtyard" || part.kind==="sailVault"){
      const assembly=part.kind==="sailVault"?sailVault(part):courtyardGeometry(part);
      for(let i=0;i<part.repeat;i++){const copy=i===0?assembly:assembly.clone();copy.position.fromArray(part.step).multiplyScalar(i);group.add(copy);}
      (part.parentId ? groups.get(part.parentId)! : root).add(group);
      continue;
    }
    const geometry = primitive(part);
    const material = new MeshStandardMaterial({
      color: new Color(part.color),
      opacity: part.opacity ?? 1,
      transparent: (part.opacity ?? 1) < 1,
      ...(part.kind === "pyramid" || part.kind === "surface" ? { side: DoubleSide } : {}),
      vertexColors: geometry.hasAttribute("color"),
      roughness: part.roughness ?? DEFAULT_PART_FINISH.roughness,
      metalness: part.metalness ?? DEFAULT_PART_FINISH.metalness,
    });
    const framing = part.kind === "pyramid" ? new Mesh(pyramidGeometry(part.dimensions,true),
      new MeshStandardMaterial({color:0x636c70, metalness:0.55, roughness:0.45, side:DoubleSide})) : undefined;
    for (let i = 0; i < part.repeat; i++) {
      const mesh = new Mesh(geometry, material);
      mesh.userData.partId = part.id;
      mesh.position.fromArray(part.step).multiplyScalar(i);
      group.add(mesh);
      if (framing) { const bars = framing.clone(); bars.userData.partId = part.id; bars.position.copy(mesh.position); group.add(bars); }
    }
    (part.parentId ? groups.get(part.parentId)! : root).add(group);
  }
  root.updateMatrixWorld(true);
  return root;
}
/** Shared by the review camera and GLB delivery. Keep grounding separate for orthographic overlays. */
export function orientedModel(object: Object3D, draft: ModelDraft) {
  const root = new Group();
  if (draft.upAxis === "Z") object.rotateX(-Math.PI / 2);
  root.add(object);
  root.rotation.y = MathUtils.degToRad(draft.heading);
  root.scale.setScalar(draft.scale);
  root.updateMatrixWorld(true);
  // Rotating a local bounding box can put an empty corner below every mesh vertex.
  const box = new Box3().setFromObject(root, draft.grounded && !draft.source);
  if (box.isEmpty()) throw new Error("emptyModel");
  return { object: root, groundOffset: draft.grounded ? -box.min.y : 0 };
}

export function disposeObject(object: Object3D) {
  const materials = new Set<Material>(),
    textures = new Set<Texture>(),
    geometries = new Set<BufferGeometry>();
  object.traverse((child) => {
    if (child instanceof Mesh) {
      geometries.add(child.geometry);
      for (const mat of Array.isArray(child.material)
        ? child.material
        : [child.material])
        materials.add(mat);
    }
  });
  for (const mat of materials) {
    for (const prop of Object.values(mat))
      if (prop instanceof Texture) textures.add(prop);
    mat.dispose();
  }
  const bitmaps = new Set<ImageBitmap>();
  for (const tex of textures) {
    if (typeof ImageBitmap !== "undefined" && tex.image instanceof ImageBitmap)
      bitmaps.add(tex.image);
    tex.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const g of geometries) g.dispose();
}
