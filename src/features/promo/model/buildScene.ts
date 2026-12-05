import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Shape,
  Texture,
  Vector2,
  Vector3,
} from "three";
import type { Material } from "three";
import { validateParts, type ModelDraft, type ModelPart } from "./types";
import { hullGeometry } from "./silhouette";
function primitive(part: ModelPart): BufferGeometry {
  let geometry: BufferGeometry;
  switch (part.kind) {
    case "hull":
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
      geometry = new ExtrudeGeometry(path, { depth: 1, bevelEnabled: false });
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
    const geometry = primitive(part);
    const material = new MeshStandardMaterial({
      color: new Color(part.color),
      roughness: 0.66,
      metalness: 0.08,
    });
    for (let i = 0; i < part.repeat; i++) {
      const mesh = new Mesh(geometry, material);
      mesh.userData.partId = part.id;
      mesh.position.fromArray(part.step).multiplyScalar(i);
      group.add(mesh);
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
  const box = new Box3().setFromObject(root);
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
