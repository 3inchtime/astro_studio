import { LoadingManager, ObjectLoader } from "three";
import { MAX_GLB_BYTES } from "./glb";

function embeddedImage(url: unknown): boolean {
  if (Array.isArray(url)) return url.every(embeddedImage);
  if (typeof url === "string") return /^data:image\/(?:png|jpeg|webp);base64,/i.test(url);
  // Three.js serializes DataTexture as an inline array of typed pixels.
  return !!url && typeof url === "object" && "data" in url && Array.isArray(url.data);
}

export function readThreeObject(bytes: ArrayBuffer) {
  if (bytes.byteLength > MAX_GLB_BYTES) throw new Error("invalidScene");
  let json;
  try { json = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("invalidScene"); }
  if (json?.metadata?.type?.toLowerCase?.() !== "object" || typeof json.object?.type !== "string")
    throw new Error("invalidScene");
  if (json.images !== undefined && (!Array.isArray(json.images) ||
    !json.images.every((image: { url?: unknown }) => embeddedImage(image?.url))))
    throw new Error("externalAsset");
  return json;
}

export async function parseThreeObject(bytes: ArrayBuffer) {
  const json = readThreeObject(bytes);
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (!embeddedImage(url)) throw new Error("externalAsset");
    return url;
  });
  try { return await new ObjectLoader(manager).parseAsync(json); }
  catch { throw new Error("invalidScene"); }
}
