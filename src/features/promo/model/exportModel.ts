import { Scene } from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { invoke } from "@tauri-apps/api/core";
import { hasTauriRuntime } from "../../../lib/desktop";
import { buildGeometry, disposeObject, orientedModel } from "./buildScene";
import { checkEmbeddedGlb } from "./glb";
import { loadGlb } from "./modelAssets";
import type { ModelRevision } from "./types";

/** glTF uses metres. Keep the studio unit separately so that a reopened model matches its cameras. */
export async function exportModelBytes(
  revision: ModelRevision,
): Promise<ArrayBuffer> {
  const { draft } = revision;
  const content = draft.source
    ? await loadGlb(draft.source)
    : buildGeometry(draft.parts);
  try {
    if (!draft.source) {
      const partNames = new Map(draft.parts.map((p) => [p.id, p.name]));
      content.traverse((node) => {
        const name = partNames.get(node.name);
        if (name) {
          node.userData.partId = node.name;
          node.name = name;
        }
      });
    }
    const { object, groundOffset } = orientedModel(content, draft);
    const metersPerUnit = draft.unit === "mm" ? 0.001 : 1;
    object.scale.multiplyScalar(metersPerUnit);
    object.position.y = groundOffset * metersPerUnit;
    const scene = new Scene();
    scene.name = revision.name;
    scene.userData.astroStudioModel = {
      version: 1,
      unit: draft.unit,
      grounded: draft.grounded,
      studioEnvironment:
        !!draft.source &&
        content.userData.astroStudioModel?.studioEnvironment !== false,
    };
    scene.add(object);
    const bytes = await new GLTFExporter().parseAsync(scene, {
      binary: true,
      onlyVisible: true,
    });
    if (!(bytes instanceof ArrayBuffer)) throw new Error("invalidGlb");
    checkEmbeddedGlb(bytes);
    return bytes;
  } finally {
    disposeObject(content);
  }
}

export async function exportReviewedModel(
  revision: ModelRevision,
): Promise<boolean> {
  const bytes = await exportModelBytes(revision);
  if (hasTauriRuntime()) return invoke<boolean>("export_reviewed_model", bytes);
  const url = URL.createObjectURL(
    new Blob([bytes], { type: "model/gltf-binary" }),
  );
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "model-" + revision.name + ".glb";
    anchor.click();
    return true;
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
