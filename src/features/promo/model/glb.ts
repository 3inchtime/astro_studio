import limits from "../../../../shared/model-import-limits.json";

export const MAX_MODEL_BYTES = limits.file_mib * 1024 * 1024;
function invalid(): never {
  throw new Error("invalidGlb");
}
function fourCC(view: DataView, offset: number) {
  return String.fromCharCode(
    ...new Uint8Array(view.buffer, view.byteOffset + offset, 4),
  );
}
function textureSize(image: DataView, mime: string): [number, number] {
  if (
    mime === "image/png" &&
    image.byteLength >= 24 &&
    image.getUint32(0) === 0x89504e47 &&
    fourCC(image, 12) === "IHDR"
  )
    return [image.getUint32(16), image.getUint32(20)];
  if (
    mime === "image/jpeg" &&
    image.byteLength >= 4 &&
    image.getUint16(0) === 0xffd8
  ) {
    let offset = 2;
    while (offset + 4 <= image.byteLength) {
      if (image.getUint8(offset++) !== 255) break;
      while (offset < image.byteLength && image.getUint8(offset) === 255)
        offset++;
      const marker = image.getUint8(offset++);
      if (marker === 0xda || marker === 0xd9) break;
      const length = image.getUint16(offset);
      if (length < 2 || offset + length > image.byteLength) break;
      if (
        [
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd,
          0xce, 0xcf,
        ].includes(marker) &&
        length >= 8
      )
        return [image.getUint16(offset + 5), image.getUint16(offset + 3)];
      offset += length;
    }
  }
  if (
    mime === "image/webp" &&
    image.byteLength >= 25 &&
    fourCC(image, 0) === "RIFF" &&
    fourCC(image, 8) === "WEBP"
  ) {
    const format = fourCC(image, 12);
    if (format === "VP8X" && image.byteLength >= 30) {
      const u24 = (i: number) =>
        image.getUint16(i, true) + (image.getUint8(i + 2) << 16);
      return [1 + u24(24), 1 + u24(27)];
    }
    if (format === "VP8L" && image.getUint8(20) === 0x2f) {
      const bits = image.getUint32(21, true);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
    if (format === "VP8 " && image.byteLength >= 30)
      return [
        image.getUint16(26, true) & 0x3fff,
        image.getUint16(28, true) & 0x3fff,
      ];
  }
  return invalid();
}
export interface PortableModel {
  unit: "relative" | "mm";
  grounded: boolean;
  studioEnvironment: boolean;
}
interface GlbMetadata {
  scene?: number;
  scenes?: {
    extras?: {
      astroStudioModel?: Partial<PortableModel> & { version?: number };
    };
  }[];

  asset: { version: string };
  buffers?: { uri?: string; byteLength: number }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[];
  images?: { uri?: string; bufferView: number; mimeType: string }[];
}
export function checkEmbeddedGlb(bytes: ArrayBuffer) {
  if (bytes.byteLength > MAX_MODEL_BYTES) throw new Error("modelTooLarge");
  if (bytes.byteLength < 20) invalid();
  const header = new DataView(bytes);
  if (
    header.getUint32(0, true) !== 0x46546c67 ||
    header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) !== bytes.byteLength ||
    header.getUint32(16, true) !== 0x4e4f534a
  )
    invalid();
  const size = header.getUint32(12, true);
  if (size % 4 || size > bytes.byteLength - 20 || size > limits.glb_metadata_mib * 1024 * 1024)
    invalid();
  let json: GlbMetadata;
  try {
    json = JSON.parse(
      new TextDecoder().decode(new Uint8Array(bytes, 20, size)),
    );
  } catch {
    return invalid();
  }
  if (json.asset?.version !== "2.0") invalid();
  const buffers = json.buffers ?? [],
    views = json.bufferViews ?? [],
    images = json.images ?? [];
  if (
    !Array.isArray(buffers) ||
    !Array.isArray(views) ||
    !Array.isArray(images) ||
    buffers.length > 1 ||
    images.length > limits.texture_count
  )
    invalid();
  if (
    buffers.some((b) => b.uri !== undefined) ||
    images.some((i) => i.uri !== undefined)
  )
    throw new Error("externalAsset");
  const offset = 20 + size,
    logical = buffers[0]?.byteLength ?? 0;
  if (!Number.isSafeInteger(logical) || logical < 0) invalid();
  if (offset === bytes.byteLength) {
    if (logical !== 0) invalid();
  } else {
    if (
      offset + 8 > bytes.byteLength ||
      header.getUint32(offset + 4, true) !== 0x004e4942
    )
      invalid();
    const bin = header.getUint32(offset, true);
    if (
      bin % 4 ||
      bin !== bytes.byteLength - offset - 8 ||
      bin < logical ||
      bin - logical > 3
    )
      invalid();
  }
  for (const v of views) {
    const start = v.byteOffset ?? 0;
    if (
      v.buffer !== 0 ||
      !buffers.length ||
      !Number.isSafeInteger(start) ||
      start < 0 ||
      !Number.isSafeInteger(v.byteLength) ||
      v.byteLength < 0 ||
      start + v.byteLength > logical
    )
      invalid();
  }
  let pixels = 0;
  for (const image of images) {
    const v = views[image.bufferView];
    if (!v) invalid();
    const data = new DataView(
      bytes,
      offset + 8 + (v.byteOffset ?? 0),
      v.byteLength,
    );
    const [w, h] = textureSize(data, image.mimeType);
    if (
      w <= 0 ||
      h <= 0 ||
      w > limits.texture_side ||
      h > limits.texture_side ||
      (pixels += w * h) > limits.texture_pixels
    )
      throw new Error("imageBudget");
  }
  const info = json.scenes?.[json.scene ?? 0]?.extras?.astroStudioModel;
  if (
    info?.version === 1 &&
    (info.unit === "relative" || info.unit === "mm") &&
    typeof info.grounded === "boolean" &&
    typeof info.studioEnvironment === "boolean"
  ) {
    return {
      unit: info.unit,
      grounded: info.grounded,
      studioEnvironment: info.studioEnvironment,
    } satisfies PortableModel;
  }
}
