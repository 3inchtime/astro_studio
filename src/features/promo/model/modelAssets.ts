import { invoke } from "@tauri-apps/api/core";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import dracoWrapper from "three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url";
import dracoWasm from "three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url";
import { LoadingManager } from "three";
import { generationErrorMessage } from "../../../lib/generationMessages";
import { hasTauriRuntime, toAssetUrl } from "../../../lib/desktop";
import { importCanvasAsset } from "../../canvas/commands";
import { pickNamedSourceImages } from "../../assets/commands";
import {
  createReference,
  createSubject,
  type Direction,
  type ModelDraft,
} from "./types";
import { checkEmbeddedGlb, MAX_GLB_BYTES, type PortableModel } from "./glb";
import { parseThreeObject, readThreeObject } from "./threeObject";

// Decoder assets are bundled with the app. Model resources use the restricted manager below.
const dracoLoader = new DRACOLoader().setDecoderPath({ js: dracoWrapper, wasm: dracoWasm });

function inspectModel(name: string, bytes: ArrayBuffer) {
  if (/\.json$/i.test(name)) { readThreeObject(bytes); return undefined; }
  return checkEmbeddedGlb(bytes);
}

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
type PickedGlb = ModelSource & { portable?: PortableModel };
export function draftFromGlb({ portable, ...source }: PickedGlb): ModelDraft {
  return {
    ...createSubject().draft,
    parts: [],
    source,
    unit: portable?.unit ?? "relative",
    grounded: portable?.grounded ?? true,
  };
}
export async function pickGlb(): Promise<PickedGlb | null> {
  if (hasTauriRuntime()) {
    const item = await invoke<FileRecord | null>("pick_promo_model").catch((cause: unknown) => {
      const reason = generationErrorMessage(cause);
      if (reason && ["invalidScene", "invalidGlb", "externalAsset", "modelTooLarge"].includes(reason))
        throw new Error(reason);
      throw new Error("modelTransferError");
    });
    if (!item) return null;
    const source = {
      modelAssetId: item.id,
      path: item.file_path,
      name:
        item.original_name ??
        item.name ??
        item.file_path.split(/[\\/]/).pop() ??
        "GLB",
    };
    const response = await fetch(toAssetUrl(item.file_path));
    if (!response.ok) throw new Error("missingModel");
    return {
      ...source,
      portable: inspectModel(source.name, await response.arrayBuffer()),
    };
  }
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".glb,.json";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  return file ? importDroppedModel(file) : null;
}
export async function importDroppedModel(file: File): Promise<PickedGlb> {
  if (!/\.(glb|json)$/i.test(file.name)) throw new Error("fileRequirements");
  if (file.size > MAX_GLB_BYTES) throw new Error("modelTooLarge");
  const bytes = await file.arrayBuffer();
  const portable = inspectModel(file.name, bytes);
  if (hasTauriRuntime()) {
    const format = file.name.toLowerCase().endsWith(".json") ? "json" : "glb";
    const item = await invoke<FileRecord>("import_dropped_model", bytes, { headers: { "x-model-format": format } });
    return { modelAssetId: item.id, path: item.file_path, name: file.name, portable };
  }
  const modelAssetId = crypto.randomUUID();
  await storeBrowserModel("readwrite", (s) => s.put(bytes, modelAssetId));
  return { modelAssetId, path: "", name: file.name, portable };
}
export async function loadGlb(source: ModelSource) {
  let data: ArrayBuffer;
  if (hasTauriRuntime()) {
    const { file_path } = await invoke<FileRecord>("resolve_promo_model", {
      id: source.modelAssetId,
    }).catch(() => { throw new Error("missingModel"); });
    const response = await fetch(toAssetUrl(file_path));
    if (!response.ok) throw new Error("missingModel");
    data = await response.arrayBuffer();
  } else {
    data = await storeBrowserModel("readonly", (s) =>
      s.get(source.modelAssetId),
    );
    if (!data) throw new Error("missingModel");
  }
  return /\.json$/i.test(source.name) ? parseThreeObject(data) : parseModelGlb(data);
}
export async function parseModelGlb(data: ArrayBuffer, restoreAppUnits = true) {
  const portable = checkEmbeddedGlb(data);
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(data:|blob:)/.test(url)) throw new Error("externalAsset");
    return url;
  });
  const gltf = await new GLTFLoader(manager).setDRACOLoader(dracoLoader).parseAsync(data, "");
  if (!portable) delete gltf.scene.userData.astroStudioModel;
  if (portable?.unit === "mm" && restoreAppUnits)
    gltf.scene.scale.multiplyScalar(1000);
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
const directionNames: Record<Direction, RegExp> = {
  front:
    /(?:^|[^a-z])(?:front(?:view)?|frontal|avant|vorne)(?:[^a-z]|$)|正面|正视|正視|前视|前視|主视|主視|正面図|정면/i,
  right:
    /(?:^|[^a-z])(?:right(?:view)?|derecha|droite|rechts)(?:[^a-z]|$)|右侧|右側|右视|右視|우측/i,
  left: /(?:^|[^a-z])(?:left(?:view)?|izquierda|gauche|links)(?:[^a-z]|$)|左侧|左側|左视|左視|좌측/i,
  rear: /(?:^|[^a-z])(?:rear(?:view)?|back(?:view)?|trasera|hinten)(?:[^a-z]|$)|背面|后视|後視|후면/i,
  top: /(?:^|[^a-z])(?:top(?:view)?|superior|dessus|oben)(?:[^a-z]|$)|顶视|頂視|俯视|俯視|上面|상면/i,
  plan: /(?:^|[^a-z])(?:plan|grundriss)(?:[^a-z]|$)|平面|평면/i,
};

function directionFromName(name: string) {
  const stem = name.replace(/\.[^.]*$/, "");
  const matches = (Object.keys(directionNames) as Direction[]).filter((dir) =>
    directionNames[dir].test(stem),
  );
  return matches.length === 1 ? matches[0] : "unassigned";
}

export async function pickReferenceImages() {
  const files = await pickNamedSourceImages();
  return Promise.all(
    files.map(async ({ name, path }) => {
      const asset = hasTauriRuntime()
        ? await importCanvasAsset(path)
        : { id: crypto.randomUUID(), file_path: path };
      const img = await loadImageSource(asset.file_path);
      return {
        ...createReference(
          directionFromName(name),
          { assetId: asset.id, path: asset.file_path, name },
          img.naturalWidth,
          img.naturalHeight,
        ),
        directionConfirmed: false,
      };
    }),
  );
}
