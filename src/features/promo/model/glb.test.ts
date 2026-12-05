import { it, expect } from "vitest";
import { checkEmbeddedGlb } from "./glb";
function glb(doc: object, data = new Uint8Array()) {
  const text = new TextEncoder().encode(
      JSON.stringify({ asset: { version: "2.0" }, ...doc }),
    ),
    len = (text.length + 3) & ~3;
  const payload = new ArrayBuffer(
    20 + len + (data.length ? 8 + ((data.length + 3) & ~3) : 0),
  );
  const view = new DataView(payload),
    bytes = new Uint8Array(payload);
  [0x46546c67, 2, payload.byteLength, len, 0x4e4f534a].forEach((n, i) =>
    view.setUint32(i * 4, n, true),
  );
  bytes.fill(32, 20, len + 20);
  bytes.set(text, 20);
  if (data.length) {
    view.setUint32(20 + len, (data.length + 3) & ~3, true);
    view.setUint32(24 + len, 0x004e4942, true);
    bytes.set(data, 28 + len);
  }
  return payload;
}
it("allows embedded buffers and validates GLB chunks before decode", () => {
  expect(() =>
    checkEmbeddedGlb(
      glb(
        {
          buffers: [{ byteLength: 4 }],
          bufferViews: [{ buffer: 0, byteLength: 4 }],
        },
        new Uint8Array(4),
      ),
    ),
  ).not.toThrow();
  expect(() =>
    checkEmbeddedGlb(glb({ buffers: [{ uri: "a.bin", byteLength: 1 }] })),
  ).toThrow();
  expect(() =>
    checkEmbeddedGlb(
      glb({ buffers: [{ byteLength: 400 }] }, new Uint8Array(4)),
    ),
  ).toThrow();
  expect(() => checkEmbeddedGlb(glb({ images: Array(65).fill({}) }))).toThrow();
});
it("rejects an oversized embedded PNG before WebGL texture allocation", () => {
  const bytes = new Uint8Array(25);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  bytes.set([73, 72, 68, 82], 12);
  const header = new DataView(bytes.buffer);
  header.setUint32(16, 99999);
  header.setUint32(20, 64);
  expect(() =>
    checkEmbeddedGlb(
      glb(
        {
          buffers: [{ byteLength: 25 }],
          bufferViews: [{ buffer: 0, byteLength: 25 }],
          images: [{ bufferView: 0, mimeType: "image/png" }],
        },
        bytes,
      ),
    ),
  ).toThrow();
});
