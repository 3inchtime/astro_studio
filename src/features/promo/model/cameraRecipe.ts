import { Box3, Vector3, OrthographicCamera, PerspectiveCamera } from "three";
import type { CameraRecipe, ReferenceView, Vec3 } from "./types";
import { orientedSize } from "./calibration";
export function createCameraRecipe(
  bounds: Box3,
  width: number,
  height: number,
): CameraRecipe {
  const target = bounds.getCenter(new Vector3()),
    radius = Math.max(0.001, bounds.getSize(new Vector3()).length() / 2);
  const fov = 36,
    halfVertical = (fov * Math.PI) / 360,
    halfHorizontal = Math.atan((Math.tan(halfVertical) * width) / height);
  const distance =
    (radius / Math.sin(Math.min(halfVertical, halfHorizontal))) * 1.12;
  const eye = new Vector3(1, 0.62, 1.55)
    .normalize()
    .multiplyScalar(distance)
    .add(target);
  return {
    id: crypto.randomUUID(),
    name: "",
    modelRevision: "",
    position: eye.toArray() as Vec3,
    cameraTarget: target.toArray() as Vec3,
    up: [0, 1, 0],
    fov,
    projection: "perspective",
    orthoHeight: radius * 2.3,
    near: Math.max(1e-5, radius / 10000),
    far: distance + radius * 1000,
    width,
    height,
    light: "studio",
    background: "#e5e3df",
  };
}
export function restoreCamera(recipe: CameraRecipe) {
  const aspect = recipe.width / recipe.height,
    h = recipe.orthoHeight / 2;
  const camera =
    recipe.projection === "orthographic"
      ? new OrthographicCamera(
          -h * aspect,
          h * aspect,
          h,
          -h,
          recipe.near,
          recipe.far,
        )
      : new PerspectiveCamera(recipe.fov, aspect, recipe.near, recipe.far);
  camera.position.fromArray(recipe.position);
  camera.up.fromArray(recipe.up);
  camera.lookAt(...recipe.cameraTarget);
  camera.updateMatrixWorld(true);
  return camera;
}
export function calibratedCamera(ref: ReferenceView, scale: number) {
  const [w, h] = orientedSize(ref),
    [x, y] = ref.origin;
  const camera = new OrthographicCamera(
    -x * scale,
    (w - x) * scale,
    y * scale,
    (y - h) * scale,
    0.001,
    4e7,
  );
  const d = 1e7;
  if (ref.direction === "top" || ref.direction === "plan") {
    camera.position.set(0, d, 0);
    camera.up.set(0, 0, -1);
  } else if (ref.direction === "right") camera.position.set(d, 0, 0);
  else if (ref.direction === "left") camera.position.set(-d, 0, 0);
  else if (ref.direction === "rear") camera.position.set(0, 0, -d);
  else camera.position.set(0, 0, d);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  return camera;
}
