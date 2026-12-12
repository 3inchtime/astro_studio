import { describe, expect, it } from "vitest";
import { Box3, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { createCameraRecipe, restoreCamera } from "./cameraRecipe";
import { centeredFrame, cubeTransform, directionLabel, fitCameraToBounds, switchProjection, viewportCamera } from "./viewportCamera";

it.each([[21, 9], [8, 1], [16, 9]])("keeps %i:%i captures clear of both viewport toolbars", (w, h) => {
  const frame = centeredFrame(842, 494, w, h);
  expect((842 - frame.width) / 2).toBeGreaterThanOrEqual(90);
  expect(frame.width / frame.height).toBeCloseTo(w / h);
});

describe.each(["perspective", "orthographic"] as const)("%s shot frame", projection => {
  it.each([[970, 420, 1080, 1920], [451, 711, 1920, 1080], [409, 412, 1024, 1024]])(
    "matches projected export pixels in a %i by %i viewport", (w, h, outputW, outputH) => {
      const recipe = createCameraRecipe(new Box3(new Vector3(-2,-1,-2), new Vector3(3,2,4)), outputW, outputH);
      recipe.projection = projection;
      recipe.cameraTarget = [2, 0.5, -1];
      const shot = restoreCamera(recipe);
      const original = shot.projectionMatrix.clone();
      const frame = centeredFrame(w, h, outputW, outputH);
      expect(frame.width / frame.height).toBeCloseTo(outputW / outputH, 10);
      const live = viewportCamera(shot, frame.width / w, frame.height / h);
      for (const point of [new Vector3(-3,1,0), new Vector3(4,2,-1), new Vector3(0,0,0)]) {
        const a = point.clone().project(shot);
        const b = point.clone().project(live);
        expect((b.x + 1) * w / 2).toBeCloseTo((w - frame.width) / 2 + (a.x + 1) * frame.width / 2, 8);
        expect((1 - b.y) * h / 2).toBeCloseTo((h - frame.height) / 2 + (1 - a.y) * frame.height / 2, 8);
      }
      expect(shot.projectionMatrix).toEqual(original);
    });
});

it.each(["perspective", "orthographic"] as const)("fits a slender tower to the portrait shot in %s", projection => {
  const box = new Box3(new Vector3(-8, 0, -9), new Vector3(8, 180, 9));
  const camera = restoreCamera({ ...createCameraRecipe(box, 900, 1600), projection });
  const direction = camera.position.clone().sub(box.getCenter(new Vector3()));
  fitCameraToBounds(camera, box, direction);
  const ys: number[] = [];
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const ndc = new Vector3(x, y, z).project(camera);
        expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y))).toBeLessThan(0.90);
        ys.push(ndc.y);
      }
    }
  }
  expect((Math.max(...ys) - Math.min(...ys)) / 2).toBeGreaterThan(0.72);
});

it("points the CSS cube toward the viewer along the orbit direction and ignores pan and distance", () => {
  const camera = new PerspectiveCamera();
  const direction = new Vector3(3, 2, -4).normalize();
  for (const target of [new Vector3(), new Vector3(8, -3, 4)]) {
    camera.position.copy(target).addScaledVector(direction, 10 + target.length());
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const css = cubeTransform(camera.matrixWorldInverse);
    const rotation = new Matrix4().fromArray(css.slice(9, -1).split(",").map(Number));
    const facing = new Vector3(direction.x, -direction.y, direction.z).applyMatrix4(rotation);
    expect(facing.distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-10);
  }
});

it("labels the actual camera direction between snapped views", () => {
  const camera = new PerspectiveCamera();
  for (const [pose, expected] of [
    [[1,0,0], "right"], [[-1,0,0], "left"], [[0,0,1], "front"], [[0,0,-1], "rear"],
    [[0,1,0], "top"], [[0,-1,0], "bottom"], [[1,1,1], "isometric"], [[1,2,3], "freeView"],
  ] as const) {
    camera.position.fromArray([...pose]); camera.lookAt(0,0,0); camera.updateMatrixWorld();
    expect(directionLabel(camera.matrixWorldInverse)).toBe(expected);
  }
});

it("preserves framing at the target while perspective makes nearer features larger", () => {
  const camera = new PerspectiveCamera(36, 1.5, 0.01, 1000);
  const target = new Vector3(3, 2, 1);
  camera.position.copy(target).add(new Vector3(0, 0, 10));
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const ortho = switchProjection(camera, target, 36);
  const restored = switchProjection(ortho, target, 36);
  const point = target.clone().add(new Vector3(1, 0, 0));
  const nearPoint = point.clone().add(new Vector3(0, 0, 4));
  expect(point.clone().project(ortho).x).toBeCloseTo(point.clone().project(camera).x);
  expect(nearPoint.clone().project(ortho).x).toBeCloseTo(point.clone().project(ortho).x);
  expect(nearPoint.clone().project(restored).x).toBeGreaterThan(point.clone().project(restored).x);
  expect(restored.position.distanceTo(camera.position)).toBeLessThan(1e-9);
});
