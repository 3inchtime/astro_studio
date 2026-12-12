import { MAX_MODEL_BYTES } from "./glb";

export function embeddedImage(url: unknown): boolean {
  if (Array.isArray(url)) return url.every(embeddedImage);
  if (typeof url === "string") return /^data:image\/(?:png|jpeg|webp);base64,/i.test(url);
  // Three.js serializes DataTexture as an inline array of typed pixels.
  return !!url && typeof url === "object" && "data" in url && Array.isArray(url.data);
}

export function readThreeObject(bytes: ArrayBuffer) {
  if (bytes.byteLength > MAX_MODEL_BYTES) throw new Error("modelTooLarge");
  let json;
  try { json = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("invalidScene"); }
  if (json?.metadata?.type?.toLowerCase?.() !== "object" || typeof json.object?.type !== "string" || !json.object.type)
    throw new Error("invalidScene");
  if (json.images !== undefined && (!Array.isArray(json.images) ||
    !json.images.every((image: { url?: unknown }) => embeddedImage(image?.url))))
    throw new Error("externalAsset");
  return json;
}
