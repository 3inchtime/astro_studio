import { Box3, Vector3, Matrix4, OrthographicCamera, PerspectiveCamera } from "three";

export type ShotCamera = PerspectiveCamera | OrthographicCamera;

// Match the vertical span on the orbit-target plane when changing projection.
export function switchProjection(camera: ShotCamera, target: Vector3, fov: number) {
  const offset = camera.position.clone().sub(target);
  let next: ShotCamera;
  if (camera instanceof PerspectiveCamera) {
    const halfHeight = offset.length() * Math.tan(camera.getEffectiveFOV() * Math.PI / 360);
    const halfWidth = halfHeight * camera.aspect;
    next = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, camera.near, camera.far);
  } else {
    const distance = (camera.top - camera.bottom) / (2 * camera.zoom * Math.tan(fov * Math.PI / 360));
    const aspect = (camera.right - camera.left) / (camera.top - camera.bottom);
    next = new PerspectiveCamera(fov, aspect, camera.near, Math.max(camera.far, camera.far + distance - offset.length()));
    offset.setLength(distance);
  }
  next.position.copy(target).add(offset);
  next.up.copy(camera.up);
  next.lookAt(target);
  next.updateMatrixWorld();
  return next;
}

export function centeredFrame(width: number, height: number, shotWidth: number, shotHeight: number) {
  // Reserve both sides for orbit controls and the orientation cube. The
  // projection uses this same inset, so the saved camera stays unchanged.
  const inset = Math.min(width * 0.22, Math.max(112, width * 0.06));
  const scale = Math.min((width - 2 * inset) / shotWidth, height * 0.88 / shotHeight);
  return { width: shotWidth * scale, height: shotHeight * scale };
}

const clipScale = new Matrix4();

// Keep the persisted camera in output-image coordinates. Scale its clip-space
// projection into the on-screen frame, extending the scene beyond all four edges.
export function viewportCamera(shot: ShotCamera, scaleX: number, scaleY: number, previous?: ShotCamera) {
  const live = shot instanceof PerspectiveCamera
    ? (previous instanceof PerspectiveCamera ? previous.copy(shot, false) : shot.clone())
    : (previous instanceof OrthographicCamera ? previous.copy(shot, false) : shot.clone());
  live.projectionMatrix.premultiply(clipScale.makeScale(scaleX, scaleY, 1));
  live.projectionMatrixInverse.copy(live.projectionMatrix).invert();
  return live;
}

export function fitCameraToBounds(camera: ShotCamera, bounds: Box3, eyeDirection: Vector3) {
  const center = bounds.getCenter(new Vector3());
  const radius = Math.max(bounds.getSize(new Vector3()).length() / 2, 0.001);
  const direction = eyeDirection.clone().normalize();
  camera.position.copy(center).add(direction);
  camera.lookAt(center);
  const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const perspective = camera instanceof PerspectiveCamera;
  const halfHeight = perspective ? Math.tan(camera.getEffectiveFOV() * Math.PI / 360) : (camera.top - camera.bottom) / 2;
  const halfWidth = perspective ? halfHeight * camera.aspect : (camera.right - camera.left) / 2;
  const margin = 1.12;
  let distance = radius * 0.01;
  let orthoScale = 0.000001;
  const offset = new Vector3();
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        offset.set(x, y, z).sub(center);
        const extent = margin * Math.max(Math.abs(offset.dot(right)) / halfWidth, Math.abs(offset.dot(up)) / halfHeight);
        distance = Math.max(distance, offset.dot(direction) + extent);
        orthoScale = Math.max(orthoScale, extent);
      }
    }
  }
  if (!perspective) {
    camera.zoom = 1 / orthoScale;
    distance = radius * 3;
  }
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.near = Math.max(1e-5, radius / 10000);
  camera.far = distance + radius * 1000;
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return center;
}

// CSS points down on Y. Reflect both coordinate bases and drop camera translation.
export function cubeTransform(view: Matrix4) {
  const m = view.elements;
  return `matrix3d(${[m[0], -m[1], m[2], 0, -m[4], m[5], -m[6], 0, m[8], -m[9], m[10], 0, 0, 0, 0, 1].join(",")})`;
}

export function directionLabel(view: Matrix4) {
  const x = view.elements[2], y = view.elements[6], z = view.elements[10];
  if (Math.abs(x) > .995) return x > 0 ? "right" : "left";
  if (Math.abs(y) > .995) return y > 0 ? "top" : "bottom";
  if (Math.abs(z) > .995) return z > 0 ? "front" : "rear";
  if ([x, y, z].every(value => Math.abs(value - 1 / Math.sqrt(3)) < .02)) return "isometric";
  return "freeView";
}
