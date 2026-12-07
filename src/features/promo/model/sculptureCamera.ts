import { Vector3 } from "three";
import {
  sculptureBasis,
  type SculptureFrame,
  type SculptureView,
} from "./sculptureSurface";

const MAX_VIEW_EDGE = 384;

export function prepareCamera(
  view: SculptureView,
  frame: SculptureFrame,
  vertices: Vector3[],
  indices: ArrayLike<number>,
) {
  const { mask, image } = view;
  if (
    !image ||
    !Number.isFinite(view.azimuth) ||
    !Number.isFinite(view.elevation) ||
    image.width !== mask.width ||
    image.height !== mask.height ||
    image.data.length !== image.width * image.height * 4
  )
    return;
  const downsample = Math.min(
    1,
    MAX_VIEW_EDGE / Math.max(image.width, image.height),
  );
  const width = Math.max(1, Math.round(image.width * downsample)),
    height = Math.max(1, Math.round(image.height * downsample));
  const light = new Float32Array(width * height).fill(-1);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i =
        Math.floor(((x + 0.5) * mask.width) / width) +
        mask.width * Math.floor(((y + 0.5) * mask.height) / height);
      if (mask.solid[i])
        light[x + y * width] =
          0.2126 * image.data[4 * i] +
          0.7152 * image.data[4 * i + 1] +
          0.0722 * image.data[4 * i + 2];
    }
  const { right, up, direction } = sculptureBasis(view.azimuth, view.elevation);
  right.multiplyScalar((width * mask.height) / (mask.width * frame.height));
  up.multiplyScalar(-height / frame.height);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const points = vertices.map(
    (v) =>
      new Vector3(
        width / 2 - 0.5 + v.dot(right),
        height / 2 - 0.5 + v.dot(up),
        v.dot(direction),
      ),
  );
  // Frontmost depth prevents a photograph of an occluder from moving hidden geometry.
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]],
      b = points[indices[i + 1]],
      c = points[indices[i + 2]];
    const bx = b.x - a.x,
      by = b.y - a.y,
      cx = c.x - a.x,
      cy = c.y - a.y;
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-8) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x))),
      x1 = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)));
    const y0 = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y))),
      y1 = Math.min(height - 1, Math.floor(Math.max(a.y, b.y, c.y)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = ((x - a.x) * cy - (y - a.y) * cx) / det,
          v = ((y - a.y) * bx - (x - a.x) * by) / det;
        if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) continue;
        const pixel = x + y * width;
        depth[pixel] = Math.max(
          depth[pixel],
          a.z + u * (b.z - a.z) + v * (c.z - a.z),
        );
      }
  }
  return { width, height, light, right, up, direction, depth, points };
}
