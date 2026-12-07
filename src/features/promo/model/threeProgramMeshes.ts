import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Vector3, type Side,
} from "three";

function invalid(reason: string): never {
  throw Error("Invalid model geometry: " + reason);
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) invalid("object expected");
  return value as Record<string, unknown>;
}

function numbers(value: unknown, size: number, limit = 1e7): number[] {
  if (!Array.isArray(value) || value.length !== size ||
      !value.every(n => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= limit))
    invalid("invalid or out-of-range numeric attribute");
  return value;
}

function fraction(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)
    invalid("material values must be in [0, 1]");
  return value;
}

/** Only bounded arrays and static material properties cross the VM boundary. */
export function readProgramMeshes(input: unknown): Group {
  if (!Array.isArray(input) || input.length === 0 || input.length > 512) invalid("expected 1–512 meshes");
  const root = new Group();
  let vertices = 0, triangles = 0;
  for (const item of input) {
    const part = record(item);
    if (typeof part.name !== "string" || part.name.length > 256) invalid("invalid mesh name");
    if (!Array.isArray(part.position)) invalid("missing positions");
    const count = part.position.length / 3;
    vertices += count;
    if (!Number.isInteger(count) || count < 3 || vertices > 160000) invalid("vertex budget");
    const indices = part.index;
    if (!(indices === null || Array.isArray(indices))) invalid("invalid indices");
    const elements = indices?.length ?? count;
    triangles += elements / 3;
    if (elements < 3 || elements % 3 || triangles > 200000) invalid("triangle budget");
    if (indices && !indices.every(n => Number.isInteger(n) && n >= 0 && n < count)) invalid("index out of bounds");
    const matrix = numbers(part.matrix, 16);
    if (matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1) invalid("expected affine transform");
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(numbers(part.position, count * 3), 3));
    if (indices) geometry.setIndex(indices);
    if (part.normal !== null) geometry.setAttribute("normal", new Float32BufferAttribute(numbers(part.normal, count * 3), 3));
    else geometry.computeVertexNormals();
    if (part.color !== null) geometry.setAttribute("color", new Float32BufferAttribute(numbers(part.color, count * 3, 1), 3));
    const m = record(part.material);
    const rgb = numbers(m.rgb, 3, 1).map(fraction);
    const side = m.side;
    if (side !== 0 && side !== 1 && side !== 2) invalid("invalid material side");
    const opacity = fraction(m.opacity);
    const material = new MeshStandardMaterial({
      color: new Color(rgb[0], rgb[1], rgb[2]), roughness: fraction(m.roughness),
      metalness: fraction(m.metalness), opacity, transparent: opacity < 1,
      side: side as Side, flatShading: m.flat === true, vertexColors: part.color !== null,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = part.name;
    mesh.matrix.fromArray(matrix);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!.clone().applyMatrix4(mesh.matrix);
    if (bounds.getSize(new Vector3()).length() > 1e8) invalid("transformed model exceeds size limit");
    root.add(mesh);
  }
  root.updateMatrixWorld(true);
  return root;
}
