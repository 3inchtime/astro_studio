import { toAssetUrl } from "../../../lib/desktop";
import { savePromoImage } from "../commands";
import { silhouetteMask } from "./silhouette";
import {
  parseSculptureManifest,
  type RegisteredAngle,
  type SculptureRegistration,
} from "./sculptureRegistration";
import type { SculptureFrame, SculptureView } from "./sculptureSurface";

export { parseSculptureManifest };
export interface SculptureFiles {
  frame: SculptureFrame;
  views: SculptureView[];
  sources: (RegisteredAngle & { png: string; original: File })[];
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("missingReference"));
    reader.readAsDataURL(file);
  });
}

async function readView(url: string, angle: RegisteredAngle) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw new Error("missingReference");
  }
  const ratio = Math.min(
    1,
    384 / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("missingReference");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const view: SculptureView = {
    azimuth: angle.azimuth,
    elevation: angle.elevation,
    image,
    mask: silhouetteMask(image, "photo"),
  };
  return { view, canvas };
}

export async function readSculptureFiles(
  files: File[],
): Promise<SculptureFiles> {
  const manifests = files.filter((f) => /\.json$/i.test(f.name));
  if (manifests.length !== 1 || manifests[0].size > 65536)
    throw new Error("invalidSculptureManifest");
  let json: unknown;
  try {
    json = JSON.parse(await manifests[0].text());
  } catch {
    throw new Error("invalidSculptureManifest");
  }
  const { frame, views: angles } = parseSculptureManifest(json);
  const selected = new Map(files.map((file) => [file.name, file]));
  if (
    selected.size !== files.length ||
    angles.some((a) => !selected.has(a.file))
  )
    throw new Error("sculptureFilesMissing");
  const views: SculptureView[] = [],
    sources: SculptureFiles["sources"] = [];
  for (const angle of angles) {
    const original = selected.get(angle.file)!;
    const signature = new Uint8Array(await original.slice(0, 8).arrayBuffer());
    if (
      signature.length !== 8 ||
      ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => v === signature[i])
    )
      throw new Error("sculptureFilesMissing");
    const url = URL.createObjectURL(original);
    try {
      const { view, canvas } = await readView(url, angle);
      views.push(view);
      sources.push({ ...angle, png: canvas.toDataURL("image/png"), original });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { frame, views, sources };
}

export async function loadSculptureViews(registration: SculptureRegistration) {
  const views: SculptureView[] = [];
  for (const source of registration.views)
    views.push((await readView(toAssetUrl(source.image.path), source)).view);
  return views;
}

export async function registerSculptureFiles(
  documentId: string,
  files: SculptureFiles,
  partId: string,
): Promise<SculptureRegistration> {
  const views: SculptureRegistration["views"] = [];
  for (const { png: _, original, ...angle } of files.sources) {
    const asset = await savePromoImage(documentId, await readDataUrl(original));
    views.push({ ...angle, image: { assetId: asset.id, path: asset.path } });
  }
  return { frame: files.frame, views, partId };
}
