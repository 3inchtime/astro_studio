import {
  Box3,
  MathUtils,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Vector3,
  type Object3D,
  OrthographicCamera,
} from "three";
import { calibratedCamera, createCameraRecipe } from "./cameraRecipe";

import type { ReferenceView } from "./types";
import { orientedSize } from "./calibration";

export interface ReferenceCameraEstimate {
  azimuth: number;
  elevation: number;
  bounds: [number, number, number, number];
}

export function parseReferenceCamera(
  value: unknown,
): ReferenceCameraEstimate | undefined {
  if (!value || typeof value !== "object") return;
  const { azimuth, elevation, bounds } =
    value as Partial<ReferenceCameraEstimate>;
  if (
    typeof azimuth !== "number" ||
    !Number.isFinite(azimuth) ||
    typeof elevation !== "number" ||
    !Number.isFinite(elevation) ||
    Math.abs(elevation) > 90 ||
    !Array.isArray(bounds) ||
    bounds.length !== 4 ||
    !bounds.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) ||
    bounds[2] - bounds[0] < 0.02 ||
    bounds[3] - bounds[1] < 0.02
  )
    return;
  return { azimuth, elevation, bounds };
}

/** Fit once to the initial draft. Subsequent renders must retain this projection. */
export function fitPhotoCamera(
  object: Object3D,
  width: number,
  height: number,
  estimate?: ReferenceCameraEstimate,
) {
  object.updateWorldMatrix(true, true);
  const box = new Box3().setFromObject(object);
  const recipe = createCameraRecipe(box, width, height);
  const camera = new PerspectiveCamera(
    recipe.fov,
    width / height,
    recipe.near,
    recipe.far,
  );
  const center = box.getCenter(new Vector3());
  camera.position.fromArray(recipe.position);
  if (estimate) {
    const distance = camera.position.distanceTo(center);
    camera.position
      .setFromSphericalCoords(
        distance,
        MathUtils.degToRad(
          90 - MathUtils.clamp(estimate.elevation, -89.99, 89.99),
        ),
        MathUtils.degToRad(estimate.azimuth),
      )
      .add(center);
  }
  camera.lookAt(center);
  camera.updateMatrixWorld(true);
  if (!estimate) return camera;

  const projected = new Box3();
  const projection = new Matrix4().multiplyMatrices(
    camera.projectionMatrix,
    camera.matrixWorldInverse,
  );
  const transform = new Matrix4(),
    point = new Vector3();
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const vertices = child.geometry.getAttribute("position");
    transform.multiplyMatrices(projection, child.matrixWorld);
    for (let i = 0; i < vertices.count; i++) {
      projected.expandByPoint(
        point.fromBufferAttribute(vertices, i).applyMatrix4(transform),
      );
    }
  });
  if (projected.isEmpty()) return camera;
  const [left, top, right, bottom] = estimate.bounds;
  const size = projected.getSize(new Vector3()),
    mid = projected.getCenter(new Vector3());
  camera.zoom = Math.min(
    (2 * (right - left)) / Math.max(size.x, 1e-9),
    (2 * (bottom - top)) / Math.max(size.y, 1e-9),
  );
  // setViewOffset shifts the final projection without changing the viewing direction.
  const dx = left + right - 1 - mid.x * camera.zoom;
  const dy = 1 - top - bottom - mid.y * camera.zoom;
  camera.setViewOffset(
    width,
    height,
    (-dx * width) / 2,
    (dy * height) / 2,
    width,
    height,
  );
  return camera;
}

/** An unscaled drawing still fixes the viewing direction. Fit it once at relative scale. */
export function fitDrawingCamera(
  object: Object3D,
  reference: ReferenceView,
  scale?: number,
): OrthographicCamera {
  if (scale !== undefined && Number.isFinite(scale) && scale > 0)
    return calibratedCamera(reference, scale);
  const [width, height] = orientedSize(reference);
  const box = new Box3().setFromObject(object),
    extent = box.getSize(new Vector3());
  const side =
    reference.direction === "left" || reference.direction === "right";
  const plan = reference.direction === "top" || reference.direction === "plan";
  const fitScale =
    1.12 *
    Math.max(
      (side ? extent.z : extent.x) / width,
      (plan ? extent.z : extent.y) / height,
      1e-8,
    );
  if (reference.originMarked) return calibratedCamera(reference, fitScale);
  const camera = calibratedCamera(
    { ...reference, origin: [width / 2, height / 2] },
    fitScale,
  );
  camera.position.add(box.getCenter(new Vector3()));
  camera.updateMatrixWorld(true);
  return camera;
}
