import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  HemisphereLight,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
  type Object3D,
  type WebGLRenderTarget,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildGeometry, disposeObject, orientedModel } from "./buildScene";
import { loadDraftGeometry } from "./draftGeometry";
import { renderContactAtlas } from "./contactAtlas";
import type { ContactCheck } from "./vehicleContacts";
import { calibrate, orientedSize } from "./calibration";
import {
  fitDrawingCamera,
  fitPhotoCamera,
  type ReferenceCameraEstimate,
} from "./referenceCamera";
import {
  hasConfirmedDirection,
  type ModelDraft,
  type ReferenceView,
} from "./types";

export function createRefinementRenderer(
  initial: ModelDraft,
  reference?: ReferenceView,
  estimate?: ReferenceCameraEstimate,
) {
  return createRenderer(
    initial, buildGeometry(initial.parts),
    draft => buildGeometry(draft.parts), reference, estimate,
  );
}

export async function createProgramRenderer(
  initial: ModelDraft,
  reference?: ReferenceView,
  estimate?: ReferenceCameraEstimate,
  signal?: AbortSignal,
) {
  const load = (draft: ModelDraft) => loadDraftGeometry(draft, signal);
  return createRenderer(initial, await load(initial), load, reference, estimate);
}

function prepare(draft: ModelDraft, geometry: Object3D) {
  try {
    return orientedModel(geometry, draft);
  } catch (error) {
    disposeObject(geometry);
    throw error;
  }
}

function createRenderer(
  initial: ModelDraft,
  geometry: Object3D,
  load: (draft: ModelDraft) => Object3D | Promise<Object3D>,
  reference?: ReferenceView,
  estimate?: ReferenceCameraEstimate,
) {
  const [width, height] = reference ? orientedSize(reference) : [384, 384];
  const scale = Math.min(1, 1024 / Math.max(width, height));
  const registeredScale =
    (reference && initial.unit === "mm" ? calibrate(reference) : null) ??
    reference?.modelUnitsPerPixel;
  const orthographic =
    !!reference &&
    hasConfirmedDirection(reference) &&
    reference.projection === "orthographic";
  const { object: first, groundOffset } = prepare(initial, geometry);
  const initialBounds = new Box3().setFromObject(first);
  const registrationY = orthographic ? 0 : groundOffset;
  first.position.y += registrationY;
  first.updateMatrixWorld(true);
  let fixedCamera: ReturnType<typeof fitDrawingCamera> | ReturnType<typeof fitPhotoCamera>;
  let alternateCamera: ReturnType<typeof fitPhotoCamera>;
  let turntable: ReturnType<typeof fitPhotoCamera>[] | undefined;
  try {
    fixedCamera = orthographic
      ? fitDrawingCamera(first, reference, registeredScale)
      : fitPhotoCamera(first, width, height, estimate);
    alternateCamera = fitPhotoCamera(first, width, height, {
      azimuth: (estimate?.azimuth ?? 35) + 90, elevation: 18, bounds: [0.06, 0.06, 0.94, 0.94],
    });
    if (!reference)
      turntable = [
        [35, 20],
        [125, 12],
        [-40, 58],
      ].map(([azimuth, elevation]) =>
        fitPhotoCamera(first, width, height, {
          azimuth,
          elevation,
          bounds: [0.08, 0.08, 0.92, 0.92],
        }),
      );
  } finally {
    disposeObject(first);
  }
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  let environment: WebGLRenderTarget | undefined;
  function dispose() {
    environment?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  const renderWidth = Math.max(1, Math.round(width * scale));
  const renderHeight = Math.max(1, Math.round(height * scale));
  try {
    renderer.setSize(renderWidth, renderHeight, false);
    renderer.setClearColor("#e5e3df");
    const key = new DirectionalLight(0xfff2de, 2.3);
    key.position.set(4, 7, 5);
    scene.add(key, new HemisphereLight(0xffffff, 0x6e7370, 1.9));
    const room = new RoomEnvironment(),
      generator = new PMREMGenerator(renderer);
    try {
      environment = generator.fromScene(room, 0.04);
    } finally {
      room.dispose();
      generator.dispose();
    }
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.65;
  } catch (error) {
    dispose();
    throw error;
  }
  async function capture(draft: ModelDraft, alternate = false): Promise<string> {
    const { object } = prepare(draft, await load(draft));
    object.position.y += registrationY;
    scene.add(object);
    try {
      if (renderer.getContext().isContextLost()) throw new Error("webgl");
      if (turntable && !alternate) {
        const sheet = document.createElement("canvas");
        sheet.width = renderWidth * turntable.length;
        sheet.height = renderHeight;
        const ctx = sheet.getContext("2d");
        if (!ctx) throw new Error("canvas");
        turntable.forEach((cam, i) => {
          renderer.render(scene, cam);
          ctx.drawImage(
            renderer.domElement,
            i * renderWidth,
            0,
            renderWidth,
            renderHeight,
          );
        });
        return sheet.toDataURL("image/png");
      }
      renderer.render(scene, alternate ? alternateCamera : fixedCamera);
      return renderer.domElement.toDataURL("image/png");
    } finally {
      scene.remove(object);
      disposeObject(object);
    }
  }
  return {
    capture,
    captureAlternate: (draft: ModelDraft) => capture(draft, true),
    async captureContacts(
      draft: ModelDraft,
      checks: readonly ContactCheck[],
    ): Promise<string> {
      if (renderer.getContext().isContextLost()) throw new Error("webgl");
      // Contact measurements share the pre-grounding frame across all revisions.
      const { object } = prepare(draft, await load(draft));
      scene.add(object);
      try {
        return renderContactAtlas(
          renderer,
          scene,
          object,
          checks,
          initialBounds,
        );
      } finally {
        scene.remove(object);
        disposeObject(object);
        renderer.setSize(renderWidth, renderHeight, false);
      }
    },
    dispose,
  };
}
