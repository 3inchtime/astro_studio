import { invoke } from "@tauri-apps/api/core";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { LoadingManager } from "three";
import { hasTauriRuntime, toAssetUrl } from "../../../lib/desktop";
import { importCanvasAsset } from "../../canvas/commands";
import { pickSourceImages } from "../../assets/commands";
import type { ModelDraft } from "./types";
import { checkEmbeddedGlb, MAX_GLB_BYTES } from "./glb";
type ModelSource = NonNullable<ModelDraft["source"]>;
type FileRecord = {
  id: string;
  file_path: string;
  original_name?: string;
  name?: string;
};
async function storeBrowserModel<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("astro-promo-models", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("glb");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result,
        tx = db.transaction("glb", mode),
        read = action(tx.objectStore("glb"));
      tx.oncomplete = () => {
        db.close();
        resolve(read.result);
      };
      tx.onabort = tx.onerror = () => {
        db.close();
        reject(tx.error || read.error);
      };
    };
  });
}
export async function pickGlb(): Promise<ModelSource | null> {
  if (hasTauriRuntime()) {
    const item = await invoke<FileRecord | null>("pick_promo_model");
    return item
      ? {
          modelAssetId: item.id,
          path: item.file_path,
          name:
            item.original_name ??
            item.name ??
            item.file_path.split(/[\\/]/).pop() ??
            "GLB",
        }
      : null;
  }
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".glb";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  if (!file) return null;
  if (file.size > MAX_GLB_BYTES) throw new Error("invalidGlb");
  const bytes = await file.arrayBuffer();
  checkEmbeddedGlb(bytes);
  const modelAssetId = crypto.randomUUID();
  await storeBrowserModel("readwrite", (s) => s.put(bytes, modelAssetId));
  return { modelAssetId, path: "", name: file.name };
}
export async function loadGlb(source: ModelSource) {
  let data: ArrayBuffer;
  if (hasTauriRuntime()) {
    const { file_path } = await invoke<FileRecord>("resolve_promo_model", {
      id: source.modelAssetId,
    });
    const response = await fetch(toAssetUrl(file_path));
    if (!response.ok) throw new Error("missingModel");
    data = await response.arrayBuffer();
  } else {
    data = await storeBrowserModel("readonly", (s) =>
      s.get(source.modelAssetId),
    );
    if (!data) throw new Error("missingModel");
  }
  checkEmbeddedGlb(data);
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(data:|blob:)/.test(url)) throw new Error("externalAsset");
    return url;
  });
  const gltf = await new GLTFLoader(manager).parseAsync(data, "");
  return gltf.scene;
}
export function loadImageSource(path: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("missingReference"));
    img.src = toAssetUrl(path);
  });
}
export async function pickReferenceImages() {
  const paths = await pickSourceImages();
  return Promise.all(
    paths.map(async (path) => {
      const asset = hasTauriRuntime()
        ? await importCanvasAsset(path)
        : { id: crypto.randomUUID(), file_path: path };
      const img = await loadImageSource(asset.file_path);
      return {
        image: { assetId: asset.id, path: asset.file_path },
        width: img.naturalWidth,
        height: img.naturalHeight,
      };
    }),
  );
}
