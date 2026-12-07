import { Color, Mesh, type MeshStandardMaterial } from "three";
import { expect, it } from "vitest";
import {
  recoverSculptureAppearance,
  scoreSculptureAppearance,
} from "./sculptureAppearance";
import { buildGeometry, disposeObject } from "./buildScene";
import { renderSculpture } from "./sculptureReview";
import { encodeSurfaceBytes } from "./surfaceHull";
import {
  confirmDraft,
  createPart,
  createSubject,
  validateParts,
} from "./types";
import { exportModelBytes } from "./exportModel";
import { parseModelGlb } from "./modelAssets";
import type { SculptureFrame, SculptureView } from "./sculptureSurface";

const frame: SculptureFrame = { target: [0, 0, 0], height: 1 };
function plates() {
  const part = createPart("hull", "Sample");
  part.position = [0, 0, 0];
  const n = 32,
    bits = new Uint8Array(n ** 3 / 8);
  for (const depth of [8, 20])
    for (let z = depth; z < depth + 3; z++)
      for (let y = 4; y < 28; y++)
        for (let x = 4; x < 28; x++) {
          const i = x + n * (y + n * z);
          bits[i >> 3] |= 1 << i % 8;
        }
  part.hull = {
    surfaceVersion: 1,
    resolution: n,
    bits: encodeSurfaceBytes(bits),
  };
  return part;
}

// These photos see a painted front plate. A second disconnected plate sits
// immediately behind it, and one camera has a severe color cast.
function photos(grayscale = false): SculptureView[] {
  return [-18, -6, 4, 14, 22].map((azimuth, j) => {
    const width = 96,
      height = 96,
      a = (azimuth * Math.PI) / 180;
    const data = new Uint8ClampedArray(4 * width * height);
    const solid = new Uint8Array(width * height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = x + width * y;
        const worldX =
          ((x + 0.5 - width / 2) / height + (7 / 32) * Math.sin(a)) /
          Math.cos(a);
        const inside =
          Math.abs(worldX) < 0.375 &&
          Math.abs((y + 0.5) / height - 0.5) < 0.375;
        const rgb =
          !inside || j === 0
            ? [4, 216, 33]
            : worldX < 0
              ? [145, 36, 23]
              : [24, 50, 132];
        data.set([...(grayscale ? [138, 138, 138] : rgb), 255], 4 * i);
        solid[i] = Number(inside);
      }
    return {
      azimuth,
      elevation: 0,
      mask: { width, height, solid, bounds: [0, 0, width, height] },
      image: { data, width, height } as ImageData,
    };
  });
}

it("recovers visible material regions, rejects an outlier camera and preserves hidden surfaces", async () => {
  const part = plates(),
    views = photos();
  const candidate = recoverSculptureAppearance(part, views, frame);
  expect(candidate?.hull?.colors).toBeTruthy();
  expect(part.hull?.colors).toBeUndefined();
  const subject = createSubject();
  subject.draft.parts = [JSON.parse(JSON.stringify(candidate))];
  subject.draft.grounded = false;
  const native = buildGeometry(subject.draft.parts);
  const loaded = await parseModelGlb(
    await exportModelBytes(confirmDraft(subject).revisions[0]),
  );
  const meshes: Mesh[] = [];
  for (const object of [native, loaded])
    object.traverse((child) => {
      if (child instanceof Mesh) meshes.push(child);
    });
  const [mesh, exported] = meshes;
  const positions = mesh.geometry.getAttribute("position"),
    colors = mesh.geometry.getAttribute("color");
  expect([...colors.array]).toEqual([
    ...exported.geometry.getAttribute("color").array,
  ]);
  expect((exported.material as MeshStandardMaterial).color.getHex()).toBe(
    0xffffff,
  );
  const stored = atob(candidate!.hull!.colors!);
  let visible = 0,
    hidden = 0;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i);
    if (Math.abs(y) > 0.14 || Math.abs(x) > 0.15 || Math.abs(x) < 0.06)
      continue;
    const rgb = new Color().fromBufferAttribute(colors, i);
    const srgb = new Color().setRGB(
      stored.charCodeAt(3 * i) / 255,
      stored.charCodeAt(3 * i + 1) / 255,
      stored.charCodeAt(3 * i + 2) / 255,
      "srgb",
    );
    expect(rgb.r).toBeCloseTo(srgb.r, 5);
    if (z > 0.2) {
      expect(x < 0 ? rgb.r : rgb.b).toBeGreaterThan(3 * rgb.g);
      visible++;
    } else if (z < -0.15) {
      expect(rgb.getHexString()).toBe(part.color.slice(1));
      hidden++;
    }
  }
  expect(visible).toBeGreaterThan(8);
  expect(hidden).toBeGreaterThan(8);
  const before = scoreSculptureAppearance(
    renderSculpture(part, views, frame),
    views,
  );
  const after = scoreSculptureAppearance(
    renderSculpture(candidate!, views, frame),
    views,
  );
  expect(after!.meanError).toBeLessThan(before!.meanError * 0.65);
  expect(after!.perView).toHaveLength(5);
  expect(after!.worstError).toBe(Math.max(...after!.perView));
  expect(after!.samples).toBe(before!.samples);
  disposeObject(native);
  disposeObject(loaded);
});

it("preserves a neutral subject and an explicitly measured color; validates encoded geometry after cache hits", () => {
  const part = plates();
  expect(recoverSculptureAppearance(part, photos(true), frame)).toBeUndefined();
  part.parameterEvidence.color = { kind: "user" };
  expect(recoverSculptureAppearance(part, photos(), frame)).toBeUndefined();
  validateParts([part]);
  part.hull!.colors = "AAAA";
  expect(() => validateParts([part])).toThrow();
  part.hull!.colors = "!".repeat(999999);
  expect(() => validateParts([part])).toThrow();
});

it("fills a small sampling gap only from matching colors on adjacent mesh faces", () => {
  const part = plates(),
    views = photos();
  for (const { mask } of views) {
    for (let y = 46; y < 50; y++)
      mask.solid.fill(0, y * mask.width, (y + 1) * mask.width);
  }
  const candidate = recoverSculptureAppearance(part, views, frame)!;
  const native = buildGeometry([candidate]);
  const mesh = native.getObjectByName(part.id)!.children[0] as Mesh;
  const pos = mesh.geometry.getAttribute("position"),
    color = mesh.geometry.getAttribute("color");
  let sampled = 0;
  for (let i = 0; i < pos.count; i++) {
    if (
      Math.abs(pos.getY(i)) > 0.01 ||
      pos.getX(i) < -0.22 ||
      pos.getX(i) > -0.12 ||
      pos.getZ(i) < 0.2
    )
      continue;
    expect(color.getX(i)).toBeGreaterThan(3 * color.getY(i));
    sampled++;
  }
  expect(sampled).toBeGreaterThan(1);
  disposeObject(native);
});
