import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import dracoWrapper from "three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url";
import dracoWasm from "three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url";
import { LoadingManager, ObjectLoader } from "three";
import { checkEmbeddedGlb } from "./glb";
import { embeddedImage, readThreeObject } from "./threeObject";

// Decoder assets are bundled with the app. Model resources use the restricted manager below.
const dracoLoader = new DRACOLoader().setDecoderPath({ js: dracoWrapper, wasm: dracoWasm });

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
