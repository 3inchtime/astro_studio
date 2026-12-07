// Executed inside the isolated VM. The renderer validates the resulting JSON independently.
(function snapshot(root) {
  if (!root?.isGroup) throw Error("Return a THREE.Group");
  root.updateMatrixWorld(true);
  const meshes = [];
  let vertices = 0;
  let triangles = 0;
  function attribute(geometry, name, size) {
    const attr = geometry.getAttribute(name);
    if (!attr) return null;
    if (attr.itemSize !== size) throw Error("Invalid " + name + " attribute size");
    const values = [];
    for (let i = 0; i < attr.count; i++) {
      values.push(attr.getX(i), attr.getY(i));
      if (size === 3) values.push(attr.getZ(i));
    }
    return values;
  }
  root.traverseVisible(node => {
    if (!node.isMesh) {
      if (node.type === "Group" || node.type === "Object3D") return;
      throw Error("Use static meshes and groups");
    }
    const g = node.geometry, m = node.material;
    if (node.isInstancedMesh || node.isSkinnedMesh || node.isBatchedMesh ||
        node.animations.length || Object.keys(g.morphAttributes).length)
      throw Error("Use static meshes");
    if (!(m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) ||
        Object.values(m).some(value => value?.isTexture))
      throw Error("Use one solid material per mesh");
    vertices += g.getAttribute("position")?.count || 0;
    triangles += (g.index?.count ?? g.getAttribute("position")?.count ?? 0) / 3;
    if (meshes.length >= 512 || vertices > 160000 || triangles > 200000)
      throw Error("Mesh budget exceeded");
    if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity)
      throw Error("Partial geometry draw ranges are unsupported");
    meshes.push({
      name: node.name, matrix: node.matrixWorld.toArray(),
      position: attribute(g, "position", 3), normal: attribute(g, "normal", 3),
      color: m.vertexColors ? attribute(g, "color", 3) : null,
      index: g.index ? Array.from(g.index.array) : null,
      material: { rgb: m.color.toArray(), roughness: m.roughness ?? 0.7,
        metalness: m.metalness ?? 0, opacity: m.transparent ? m.opacity : 1,
        side: m.side, flat: m.flatShading === true }
    });
  });
  const result = JSON.stringify(meshes);
  if (result.length > 16 * 1024 * 1024) throw Error("Geometry output too large");
  return result;
})
