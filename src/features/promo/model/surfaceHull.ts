export interface Hull {
  surfaceVersion?: 1;
  // One inward displacement byte per surface-net vertex, in extraction order.
  relief?: string;
  // Packed sRGB albedo triplets in the same stable vertex order as relief.
  colors?: string;
  resolution: number;
  bits: string;
}

export function validSurfaceResolution(n: number) {
  return Number.isInteger(n) && n >= 16 && n <= 96;
}

export function encodeSurfaceBytes(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

export function reliefDepth(dimensions: number[], n: number) {
  return Math.max(...dimensions) * Math.min(0.065, 5 / n);
}

export function decodeHullBits(hull: Hull) {
  return Uint8Array.from(atob(hull.bits), (char) => char.charCodeAt(0));
}

export function surfaceSamples(n: number, bytes: Uint8Array) {
  const stride = n + 2,
    plane = stride * stride;
  const samples = new Uint8Array(stride ** 3);
  for (let z = 0, i = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, i++)
        samples[x + 1 + stride * (y + 1) + plane * (z + 1)] =
          (bytes[i >> 3] >> (i % 8)) & 1;
  return samples;
}

export function mixedCell(
  samples: Uint8Array,
  origin: number,
  stride: number,
  plane: number,
) {
  const v = samples[origin];
  return (
    v !== samples[origin + 1] ||
    v !== samples[origin + stride] ||
    v !== samples[origin + stride + 1] ||
    v !== samples[origin + plane] ||
    v !== samples[origin + plane + 1] ||
    v !== samples[origin + plane + stride] ||
    v !== samples[origin + plane + stride + 1]
  );
}

// A smooth hull emits one quad per exposed voxel face. Count before allocating
// geometry, including when loading untrusted saved documents or multiplying parts.
const cachedBudget = new WeakMap<
  Hull,
  {
    bits: string;
    resolution: number;
    relief?: string;
    colors?: string;
    triangles: number;
  }
>();
export function surfaceTriangleCount(hull: Hull) {
  const n = hull.resolution;
  const byteCount = Math.ceil(n ** 3 / 8);
  if (
    hull.surfaceVersion !== 1 ||
    !validSurfaceResolution(n) ||
    typeof hull.bits !== "string" ||
    hull.bits.length !== 4 * Math.ceil(byteCount / 3)
  )
    throw new Error("invalidPart");
  const cached = cachedBudget.get(hull);
  if (
    cached?.bits === hull.bits &&
    cached.resolution === n &&
    cached.relief === hull.relief &&
    cached.colors === hull.colors
  )
    return cached.triangles;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(hull.bits)) throw new Error("invalidPart");
  const bytes = decodeHullBits(hull);
  if (bytes.length !== byteCount) throw new Error("invalidPart");
  const filled = (i: number) => bytes[i >> 3] & (1 << (i % 8));
  let faces = 0;
  for (let z = 0, i = 0; z < n; z++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++, i++) {
        if (!filled(i)) continue;
        if (!x || !filled(i - 1)) faces++;
        if (x === n - 1 || !filled(i + 1)) faces++;
        if (!y || !filled(i - n)) faces++;
        if (y === n - 1 || !filled(i + n)) faces++;
        if (!z || !filled(i - n * n)) faces++;
        if (z === n - 1 || !filled(i + n * n)) faces++;
      }
  if (!faces) throw new Error("invalidPart");
  const triangles = faces * 2;
  if (hull.relief !== undefined || hull.colors !== undefined) {
    const attributes = [
      [hull.relief, 1],
      [hull.colors, 3],
    ] as const;
    for (const [encoded, channels] of attributes) {
      if (encoded === undefined) continue;
      const maxBytes = channels * Math.min(200_002, 4 * faces);
      if (
        typeof encoded !== "string" ||
        encoded.length > 4 * Math.ceil(maxBytes / 3) ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
      )
        throw new Error("invalidPart");
    }
    const samples = surfaceSamples(n, bytes),
      stride = n + 2,
      plane = stride * stride;
    let vertices = 0;
    for (let z = 0; z <= n; z++)
      for (let y = 0; y <= n; y++)
        for (let x = 0; x <= n; x++)
          if (mixedCell(samples, x + y * stride + z * plane, stride, plane))
            vertices++;
    for (const [encoded, channels] of attributes) {
      const expected = vertices * channels;
      if (
        encoded !== undefined &&
        (encoded.length !== 4 * Math.ceil(expected / 3) ||
          atob(encoded).length !== expected)
      )
        throw new Error("invalidPart");
    }
  }
  cachedBudget.set(hull, {
    bits: hull.bits,
    resolution: n,
    triangles,
    relief: hull.relief,
    colors: hull.colors,
  });
  return triangles;
}
