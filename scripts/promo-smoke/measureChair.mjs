// Read binary GLB geometry in world coordinates without the app's loader, model
// metadata, tube dimensions, or accessor extrema. Output all measurements in mm.
import assert from "node:assert/strict";
import { Box3, Matrix4, Quaternion, Vector3 } from "three";

export function measureChair(bytes, armrestId) {
  const armIds = new Set(Array.isArray(armrestId) ? armrestId : [armrestId]);
  assert.equal(bytes.toString("ascii", 0, 4), "glTF");
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, jsonEnd));
  const binary = bytes.subarray(jsonEnd + 8);
  function accessor(i) {
    const a = gltf.accessors[i],
      view = gltf.bufferViews[a.bufferView];
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const names = {
      5121: ["readUInt8", 1],
      5123: ["readUInt16LE", 2],
      5125: ["readUInt32LE", 4],
      5126: ["readFloatLE", 4],
    };
    const [read, size] = names[a.componentType];
    const n = a.type === "SCALAR" ? 1 : 3;
    const stride = view.byteStride ?? size * n;
    return Array.from({ length: a.count }, (_, row) =>
      Array.from({ length: n }, (_, col) => binary[read](start + row * stride + col * size)),
    );
  }
  const extents = new Map();
  const rightSection = new Box3(),
    leftSection = new Box3();
  function visit(i, parent, inheritedId) {
    const node = gltf.nodes[i];
    const matrix = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
          new Vector3(...(node.translation ?? [0, 0, 0])),
          new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
          new Vector3(...(node.scale ?? [1, 1, 1])),
        );
    matrix.premultiply(parent);
    const id = node.extras?.partId ?? inheritedId;
    for (const primitive of gltf.meshes?.[node.mesh]?.primitives ?? []) {
      const points = accessor(primitive.attributes.POSITION).map((row) =>
        new Vector3(...row).applyMatrix4(matrix).multiplyScalar(1000),
      );
      const bounds = extents.get(id) ?? new Box3();
      points.forEach((v) => bounds.expandByPoint(v));
      extents.set(id, bounds);
      if (!armIds.has(id)) continue;
      // Intersect the right-hand side tube's straight section with the Z=0 plane.
      // Both in-plane diameters must stay equal when increasing the distance between arms.
      const index =
        primitive.indices === undefined ? points.map((_, j) => j) : accessor(primitive.indices).flat();
      for (let j = 0; j < index.length; j += 3) {
        for (let k = 0; k < 3; k++) {
          const a = points[index[j + k]],
            b = points[index[j + ((k + 1) % 3)]];
          if (a.z * b.z > 0 || a.z === b.z) continue;
          const cut = a.clone().lerp(b, -a.z / (b.z - a.z));
          (cut.x < 0 ? leftSection : rightSection).expandByPoint(cut);
        }
      }
    }
    for (const child of node.children ?? []) visit(child, matrix, id);
  }
  for (const i of gltf.scenes[gltf.scene ?? 0].nodes) visit(i, new Matrix4());
  assert(!rightSection.isEmpty() && !leftSection.isEmpty(), "Missing a transverse rail section");
  const size = rightSection.getSize(new Vector3());
  const left = leftSection.getSize(new Vector3());
  const rails = new Box3();
  for (const id of armIds) rails.union(extents.get(id));
  const bounds = new Box3();
  for (const extent of extents.values()) bounds.union(extent);
  return {
    envelope: bounds.getSize(new Vector3()).toArray(),
    outerSpan: rails.getSize(new Vector3()).x,
    leftDiameter: [left.x, left.y],
    leftCenter: leftSection.getCenter(new Vector3()).x,
    rightCenter: rightSection.getCenter(new Vector3()).x,
    diameterX: size.x,
    diameterY: size.y,
    otherParts: Object.fromEntries(
      [...extents]
        .filter(([id]) => !armIds.has(id))
        .map(([id, box]) => [id, [...box.min.toArray(), ...box.max.toArray()]]),
    ),
  };
}
