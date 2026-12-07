import { Color, Matrix3, Mesh, Vector3 } from "three";
import { buildGeometry, disposeObject } from "./buildScene";
import type { ModelPart } from "./types";
import type { SculptureFrame, SculptureView } from "./sculptureSurface";

interface Panel {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}

export interface SculptureRender {
  panels: Panel[];
  perView: number[];
  fit: number;
}

/** Rasterize the actual candidate triangles into each registered camera. Both the
 * contour check and visual judge use these pixels, including self-occlusion. */
export function renderSculpture(
  part: ModelPart,
  views: SculptureView[],
  frame: SculptureFrame,
): SculptureRender {
  const group = buildGeometry([part]);
  const vertices: number[] = [],
    light: number[] = [],
    triangles: number[] = [],
    albedo: number[] = [];
  const world = new Vector3(),
    normal = new Vector3(),
    lightDir = new Vector3(-0.45, 0.75, 0.5).normalize();
  try {
    group.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      const positions = mesh.geometry.getAttribute("position"),
        normals = mesh.geometry.getAttribute("normal"),
        colors = mesh.geometry.getAttribute("color");
      const materialColor = mesh.material.color as Color,
        tint = new Color();
      const transform = new Matrix3().getNormalMatrix(mesh.matrixWorld),
        offset = light.length;
      for (let i = 0; i < positions.count; i++) {
        world.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        vertices.push(
          world.x - frame.target[0],
          world.y - frame.target[1],
          world.z - frame.target[2],
        );
        normal.fromBufferAttribute(normals, i).applyNormalMatrix(transform);
        tint.copy(materialColor);
        if (colors) {
          tint.r *= colors.getX(i);
          tint.g *= colors.getY(i);
          tint.b *= colors.getZ(i);
        }
        tint.convertLinearToSRGB();
        albedo.push(tint.r * 255, tint.g * 255, tint.b * 255);
        light.push(0.39 + 0.61 * Math.max(0, normal.dot(lightDir)));
      }
      const index = mesh.geometry.index;
      for (let i = 0; i < (index?.count ?? positions.count); i++)
        triangles.push(offset + (index ? index.getX(i) : i));
    });
  } finally {
    disposeObject(group);
  }
  const perView: number[] = [];
  const panels = views.map(({ mask, azimuth, elevation }) => {
    const size = Math.min(1, 192 / Math.max(mask.width, mask.height));
    const width = Math.max(1, Math.round(mask.width * size)),
      height = Math.max(1, Math.round(mask.height * size));
    const az = (azimuth * Math.PI) / 180,
      el = (elevation * Math.PI) / 180;
    const ca = Math.cos(az),
      sa = Math.sin(az),
      ce = Math.cos(el),
      se = Math.sin(el);
    const screen = new Float32Array(vertices.length),
      depth = new Float32Array(width * height).fill(-Infinity);
    const pixels = new Uint8ClampedArray(width * height * 4);
    const scale = height / frame.height;
    for (let i = 0; i < vertices.length; i += 3) {
      const x = vertices[i],
        y = vertices[i + 1],
        z = vertices[i + 2],
        horizontal = sa * x + ca * z;
      screen[i] = width / 2 + scale * (ca * x - sa * z);
      screen[i + 1] = height / 2 - scale * (ce * y - se * horizontal);
      screen[i + 2] = ce * horizontal + se * y;
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i],
        b = triangles[i + 1],
        c = triangles[i + 2];
      const ax = screen[3 * a],
        ay = screen[3 * a + 1],
        bx = screen[3 * b],
        by = screen[3 * b + 1],
        cx = screen[3 * c],
        cy = screen[3 * c + 1];
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(det) < 1e-8) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
        x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
        y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const u =
            ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / det;
          const v =
              ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / det,
            w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const p = x + width * y,
            z =
              u * screen[3 * a + 2] +
              v * screen[3 * b + 2] +
              w * screen[3 * c + 2];
          if (z <= depth[p]) continue;
          depth[p] = z;
          const shade = u * light[a] + v * light[b] + w * light[c];
          for (let k = 0; k < 3; k++)
            pixels[p * 4 + k] =
              shade *
              (u * albedo[a * 3 + k] +
                v * albedo[b * 3 + k] +
                w * albedo[c * 3 + k]);
          pixels[p * 4 + 3] = 255;
        }
    }
    let intersection = 0,
      union = 0;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const solid =
          !!mask.solid[
            Math.floor(((x + 0.5) * mask.width) / width) +
              mask.width * Math.floor(((y + 0.5) * mask.height) / height)
          ];
        const predicted = pixels[(x + y * width) * 4 + 3] > 0;
        if (solid && predicted) intersection++;
        if (solid || predicted) union++;
      }
    perView.push(union ? intersection / union : 0);
    return { width, height, pixels };
  });
  return {
    panels,
    perView,
    fit: perView.reduce((sum, s) => sum + s, 0) / perView.length,
  };
}

export function sculptureSheet(panels: Panel[]) {
  const canvas = document.createElement("canvas"),
    cols = Math.min(4, panels.length),
    tile = 192;
  canvas.width = cols * tile;
  canvas.height = tile * Math.ceil(panels.length / cols);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#e8e6e2";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const source = document.createElement("canvas");
  panels.forEach(({ width, height, pixels }, i) => {
    source.width = width;
    source.height = height;
    const s = source.getContext("2d");
    if (!s) throw new Error("canvas");
    const image = s.createImageData(width, height);
    image.data.set(pixels);
    s.putImageData(image, 0, 0);
    const ratio = tile / Math.max(width, height);
    ctx.drawImage(
      source,
      tile * (i % cols) + (tile - width * ratio) / 2,
      tile * Math.floor(i / cols) + (tile - height * ratio) / 2,
      width * ratio,
      height * ratio,
    );
  });
  return canvas.toDataURL("image/png");
}
