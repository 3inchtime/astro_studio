import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ACESFilmicToneMapping,
  AxesHelper,
  GridHelper,
  Mesh,
  type Matrix4,
  MOUSE,
  TOUCH,
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  NoToneMapping,
  PMREMGenerator,
  type WebGLCubeRenderTarget,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { calibrate, orientedSize } from "./calibration";
import {
  createCameraRecipe,
  restoreCamera,
  calibratedCamera,
} from "./cameraRecipe";
import {
  disposeObject, orientedModel, usesStudioEnvironment,
} from "./buildScene";
import { inspectionCamera } from "./inspection";
import { hasDraftGeometry, loadDraftGeometry } from "./draftGeometry";
import { ArmrestBand, type BandGuide } from "./ArmrestBand";
import { ReferenceImage } from "./ReferenceImage";
import {
  DIFFERENCE_LIMIT,
  DifferenceOverlay,
  DifferenceLegend,
} from "./DifferenceOverlay";
import type {
  CameraRecipe,
  ModelDraft,
  ReferenceView,
  Vec2,
  Vec3,
} from "./types";
import type { ModelStrings } from "./strings";

import { centeredFrame, fitCameraToBounds, switchProjection, viewportCamera, type ShotCamera as Camera } from "./viewportCamera";
import "./sceneViewport.css";

export type ScenePreset = "front" | "rear" | "side" | "left" | "top" | "bottom" | "iso";
type WireMaterial = { wireframe: boolean };
interface Engine {
  renderer: WebGLRenderer;
  scene: Scene;
  root: Group;
  camera: Camera;
  controls: OrbitControls;
  displayCamera?: Camera;
  syncOrientation?: (view: Matrix4) => void;
  scaleX: number;
  scaleY: number;
  grid: GridHelper;
  axes: AxesHelper;
  wireMaterials: Set<WireMaterial>;
  wireframe: boolean;
  ready: boolean;
  loadedDraft?: ModelDraft;
  fittedView?: object;
  reviewFrame?: { view: ReferenceView; base?: ModelDraft; draft: ModelDraft };
  freeFrame?: { draft: ModelDraft; savedId?: string; poseKey: number };
  groundOffset: number;
  studioEnvironment?: WebGLCubeRenderTarget;
  key: DirectionalLight;
  fill: HemisphereLight;
}
export interface SceneApi {
  setProjection: (mode: CameraRecipe["projection"]) => void;
  fitModel: () => void;
  matchesCamera: (saved: CameraRecipe) => boolean;
  setView: (view: ScenePreset) => void;
  captureReview: () => string;
  captureInspectionView: (view: ReferenceView) => string;
  capture: (
    name: string,
    modelRevision: string,
    exact?: CameraRecipe,
  ) => { camera: CameraRecipe; rgbaPng: string; rgbPng: string };
}
interface Props {
  freeViewport?: boolean;
  fullViewport?: boolean;
  onProjectionChange?: (mode: CameraRecipe["projection"]) => void;
  onCameraOrientation?: (view: Matrix4) => void;
  showFrame?: boolean;
  navigationMode?: "orbit" | "pan";
  showGrid?: boolean;
  showAxes?: boolean;
  wireframe?: boolean;
  draft: ModelDraft;
  width: number;
  height: number;
  review?: ReferenceView;
  reviewBase?: ModelDraft;
  compare?: boolean;
  bandGuide?: BandGuide;
  difference?: boolean;
  lockOrbit?: boolean;
  opacity: number;
  light: CameraRecipe["light"];
  fov: number;
  saved?: CameraRecipe;
  poseKey: number;
  markers?: Vec2[];
  marking?: boolean;
  onMark?: (point: Vec2) => void;
  onSelect?: (id: string) => void;
  onMove: () => void;
  onError: (error: string) => void;
  viewIdentity?: object;
  readyChange: (value: boolean) => void;
  words: ModelStrings;
}
function lightSettings(engine: Engine, light: CameraRecipe["light"]) {
  engine.key.color.set(light === "evening" ? 0xffc089 : 0xfff2de);
  engine.key.position.set(
    light === "evening" ? -3 : 4,
    light === "evening" ? 2 : 7,
    5,
  );
  engine.key.intensity = light === "daylight" ? 2.9 : 2.3;
  engine.fill.intensity = light === "evening" ? 1.25 : 1.9;
}
function draw(engine: Engine) {
  if (engine.syncOrientation) {
    engine.camera.updateMatrixWorld();
    engine.syncOrientation(engine.camera.matrixWorldInverse);
  }
  if (engine.scaleX === 1 && engine.scaleY === 1 && !engine.wireframe && !engine.grid.visible && !engine.axes.visible) {
    engine.displayCamera = undefined;
    engine.renderer.render(engine.scene, engine.camera);
    return;
  }
  engine.camera.updateMatrixWorld();
  const camera = viewportCamera(engine.camera, engine.scaleX, engine.scaleY, engine.displayCamera);
  engine.displayCamera = camera;
  camera.layers.enable(1);
  if (engine.wireframe) for (const material of engine.wireMaterials) material.wireframe = true;
  try {
    engine.renderer.render(engine.scene, camera);
  } finally {
    if (engine.wireframe) for (const material of engine.wireMaterials) material.wireframe = false;
  }
}
function readReviewRender<T>(
  engine: Engine | null,
  props: Props,
  limit: number,
  alpha: number,
  read: (canvas: HTMLCanvasElement) => T,
  inspectView?: ReferenceView,
) {
  const view = inspectView ?? props.review;
  if (
    !view ||
    !engine?.ready ||
    engine.loadedDraft !== props.draft ||
    engine.fittedView !== props.viewIdentity ||
    engine.renderer.getContext().isContextLost()
  )
    throw new Error("emptyModel");
  const [w, h] = orientedSize(view);
  const displayY = engine.root.position.y;
  const camera = inspectView ? inspectionCamera(props.draft, inspectView) : engine.camera;
  const ratio = Math.min(1, limit / Math.max(w, h));
  const r = engine.renderer,
    size = r.getSize(new Vector2()),
    dpr = r.getPixelRatio();
  const color = r.getClearColor(new Color()),
    oldAlpha = r.getClearAlpha();
  try {
    r.setPixelRatio(1);
    r.setSize(
      Math.max(1, Math.round(w * ratio)),
      Math.max(1, Math.round(h * ratio)),
      false,
    );
    r.setClearColor("#e5e3df", alpha);
    if (inspectView) engine.root.position.y = 0;
    r.render(engine.scene, camera);
    return read(r.domElement);
  } finally {
    engine.root.position.y = displayY;
    r.setPixelRatio(dpr);
    r.setSize(size.x, size.y, false);
    r.setClearColor(color, oldAlpha);
    draw(engine);
  }
}
export const SceneView = forwardRef<SceneApi, Props>(
  function SceneView(props, ref) {
    const host = useRef<HTMLDivElement>(null),
      shell = useRef<HTMLDivElement>(null),
      engine = useRef<Engine | null>(null);
    const latest = useRef(props);
    latest.current = props;
    const [renderError, setRenderError] = useState("");
    const [size, setSize] = useState({ width: 360, height: 280 });
    const [version, setVersion] = useState(0);
    const fullViewport = !!props.fullViewport && !props.review;
    const sourceSize = props.review
      ? orientedSize(props.review)
      : props.freeViewport && !fullViewport ? [size.width, size.height] : [props.width, props.height];
    const frame = centeredFrame(size.width, size.height, sourceSize[0], sourceSize[1]);
    const fit = Math.min(
      size.width / sourceSize[0],
      size.height / sourceSize[1],
    );
    const width = Math.max(1, Math.round(fullViewport ? size.width : sourceSize[0] * fit)),
      height = Math.max(1, Math.round(fullViewport ? size.height : sourceSize[1] * fit));
    useLayoutEffect(() => {
      if (!shell.current) return;
      const shellEl = shell.current,
        measure = () => {
          const b = shellEl.getBoundingClientRect();
          if (b.width > 0 && b.height > 0)
            setSize({ width: b.width, height: b.height });
        };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(shellEl);
      return () => observer.disconnect();
    }, []);
    useEffect(() => {
      if (!host.current) return;
      const el = host.current;
      let renderer: WebGLRenderer;
      try {
        renderer = new WebGLRenderer({
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: false,
        });
      } catch {
        setRenderError("webgl");
        latest.current.readyChange(false);
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      el.append(renderer.domElement);
      const scene = new Scene(),
        camera = new PerspectiveCamera(),
        root = new Group();
      const key = new DirectionalLight(),
        fill = new HemisphereLight(0xffffff, 0x6e7370);
      const grid = new GridHelper(1, 30, 0x82928f, 0xa3aaa8);
      const axes = new AxesHelper(1);
      for (const helper of [grid, axes]) {
        helper.layers.set(1);
        helper.visible = false;
      }
      scene.add(root, key, fill, grid, axes);
      const controls = new OrbitControls(camera, renderer.domElement);
      const e: Engine = {
        scene,
        renderer,
        root,
        camera,
        controls,
        key,
        fill,
        syncOrientation: latest.current.onCameraOrientation,
        scaleX: 1, scaleY: 1,
        grid, axes, wireMaterials: new Set(), wireframe: false,
        ready: false,
        groundOffset: 0,
      };
      engine.current = e;
      lightSettings(e, "studio");
      const change = () => draw(e);
      controls.addEventListener("change", change);
      const moved = () => {
        if (controls.enabled) latest.current.onMove();
      };
      controls.addEventListener("end", moved);
      let start = [0, 0];
      const down = (event: PointerEvent) => {
        start = [event.clientX, event.clientY];
      };
      const up = (event: PointerEvent) => {
        if (Math.hypot(event.clientX - start[0], event.clientY - start[1]) > 4)
          return;
        const rect = renderer.domElement.getBoundingClientRect(),
          x = (event.clientX - rect.left) / rect.width,
          y = (event.clientY - rect.top) / rect.height;
        const p = latest.current;
        if (p.marking && p.review) {
          const [w, h] = orientedSize(p.review);
          p.onMark?.([x * w, y * h]);
          return;
        }
        if (!p.onSelect) return;
        const ray = new Raycaster();
        ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), e.displayCamera ?? e.camera);
        const hit = ray.intersectObjects(e.root.children, true)[0];
        if (typeof hit?.object.userData.partId === "string")
          p.onSelect(hit.object.userData.partId);
      };
      const lost = (event: Event) => {
        event.preventDefault();
        setRenderError("webgl");
        e.ready = false;
        latest.current.readyChange(false);
      };
      renderer.domElement.addEventListener("pointerdown", down);
      renderer.domElement.addEventListener("pointerup", up);
      renderer.domElement.addEventListener("webglcontextlost", lost);
      return () => {
        engine.current = null;
        renderer.domElement.removeEventListener("pointerdown", down);
        renderer.domElement.removeEventListener("pointerup", up);
        renderer.domElement.removeEventListener("webglcontextlost", lost);
        controls.removeEventListener("change", change);
        controls.removeEventListener("end", moved);
        controls.dispose();
        grid.dispose();
        axes.dispose();
        disposeObject(root);
        e.studioEnvironment?.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
    }, []);
    useEffect(() => {
      const e = engine.current;
      if (!e) return;
      let active = true;
      e.ready = false;
      e.loadedDraft = undefined;
      e.wireMaterials.clear();
      latest.current.readyChange(false);
      setRenderError("");
      for (const item of [...e.root.children]) {
        e.root.remove(item);
        disposeObject(item);
      }
      if (!hasDraftGeometry(props.draft)) {
        draw(e);
        return;
      }
      const controller = new AbortController();
      const build = async () => {
        const object = await loadDraftGeometry(props.draft, controller.signal);
        if (!active) {
          disposeObject(object);
          return;
        }
        // Show program materials with the same highlight roll-off seen by the visual reviewer.
        e.renderer.toneMapping = props.draft.program ? ACESFilmicToneMapping : NoToneMapping;
        const studioLighting = usesStudioEnvironment(props.draft, object);
        if (studioLighting && !e.studioEnvironment) {
          // Principled metallic, clear-coat and sheen surfaces need a reflection environment.
          // Generate it locally once, so reopening a model has no network dependency.
          const room = new RoomEnvironment();
          const generator = new PMREMGenerator(e.renderer);
          try {
            e.studioEnvironment = generator.fromScene(room, 0.04);
          } finally {
            generator.dispose();
            room.dispose();
          }
        }
        e.scene.environment = studioLighting
          ? (e.studioEnvironment?.texture ?? null)
          : null;
        e.scene.environmentIntensity = 0.65;
        try {
          const prepared = orientedModel(object, props.draft);
          e.groundOffset = prepared.groundOffset;
          e.root.add(prepared.object);
          prepared.object.traverse(child => {
            if (!(child instanceof Mesh)) return;
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            for (const material of materials) {
              if (material.wireframe === false) e.wireMaterials.add(material);
            }
          });
          const span = Math.max(0.001, new Box3().setFromObject(prepared.object).getSize(new Vector3()).length());
          e.grid.scale.setScalar(span * 3);
          e.axes.scale.setScalar(span * 0.4);
        } catch (error) {
          disposeObject(object);
          throw error;
        }
        e.root.updateMatrixWorld(true);
        e.loadedDraft = props.draft;
        setVersion((v) => v + 1);
      };
      build().catch((err) => {
        if (active) {
          setRenderError(err.message);
          props.onError(err.message);
        }
      });
      return () => {
        active = false;
        controller.abort();
      };
    }, [props.draft, props.onError]);
    // Fit only when a new model is loaded or the view is intentionally reset; normal resize keeps the saved projection.
    useEffect(() => {
      const e = engine.current;
      if (
        !e?.root.children.length ||
        e.loadedDraft !== props.draft ||
        e.renderer.getContext().isContextLost()
      )
        return;
      e.root.position.y =
        props.review?.projection === "orthographic" ? 0 : e.groundOffset;
      e.root.updateMatrixWorld(true);
      // Keep the same framing across a local preview, discard and apply. In
      // particular, relative-scale drawings must not refit to the changed bounds.
      const sameFrame =
        props.review &&
        e.reviewFrame?.view === props.review &&
        (e.reviewFrame.base === props.reviewBase ||
          e.reviewFrame.draft === props.draft);
      const freeFrame = e.freeFrame;
      if (
        !props.review &&
        freeFrame?.draft === props.draft &&
        freeFrame.savedId === props.saved?.id &&
        freeFrame.poseKey === props.poseKey
      ) {
        // Changing the lens or output aspect preserves the photographer's orbit and pan.
        const aspect = sourceSize[0] / sourceSize[1];
        if (e.camera instanceof PerspectiveCamera) {
          e.camera.fov = props.fov;
          e.camera.aspect = aspect;
        } else {
          const halfWidth = (e.camera.top - e.camera.bottom) * aspect / 2;
          const center = (e.camera.right + e.camera.left) / 2;
          e.camera.left = center - halfWidth;
          e.camera.right = center + halfWidth;
        }
        e.camera.updateProjectionMatrix();
      } else if (!sameFrame) {
        const bounds = new Box3().setFromObject(e.root);
        const recipe =
          props.saved ??
          createCameraRecipe(bounds, sourceSize[0], sourceSize[1]);
        let camera: Camera;
        if (props.review && props.review.projection !== "sketch") {
          const relativeScale =
            Math.max(bounds.getSize(new Vector3()).length(), 0.001) /
            Math.min(...orientedSize(props.review));
          camera = calibratedCamera(
            props.review,
            (props.draft.unit === "mm" ? calibrate(props.review) : undefined) ??
              props.review.modelUnitsPerPixel ??
              relativeScale,
          );
        } else {
          camera = restoreCamera({
            ...recipe,
            fov: props.fov,
            width: sourceSize[0],
            height: sourceSize[1],
          });
        }
        if (fullViewport && !props.saved) {
          fitCameraToBounds(camera, bounds, camera.position.clone().sub(bounds.getCenter(new Vector3())));
        }
        e.camera = camera;
        e.controls.object = camera;
        e.controls.target.fromArray(recipe.cameraTarget);
      }
      props.onProjectionChange?.(e.camera instanceof PerspectiveCamera ? "perspective" : "orthographic");
      e.reviewFrame = props.review
        ? { view: props.review, base: props.reviewBase, draft: props.draft }
        : undefined;
      e.freeFrame = props.review
        ? undefined
        : { draft: props.draft, savedId: props.saved?.id, poseKey: props.poseKey };
      e.controls.enabled =
        !props.marking &&
        !props.lockOrbit &&
        (!props.review || props.review.projection === "sketch");
      if (e.controls.enabled) e.controls.update();
      draw(e);
      // A loaded mesh can only be photographed after its camera has been fitted.
      if (!e.ready || e.fittedView !== props.viewIdentity) {
        e.ready = true;
        e.fittedView = props.viewIdentity;
        props.readyChange(true);
      }
    }, [
      version,
      props.draft,
      props.viewIdentity,
      props.saved,
      props.poseKey,
      props.review,
      props.reviewBase,
      props.lockOrbit,
      props.marking,
      props.fov,
      fullViewport,
      sourceSize[0],
      sourceSize[1],
    ]);
    useEffect(() => {
      const e = engine.current;
      if (!e) return;
      e.scaleX = fullViewport ? frame.width / width : 1;
      e.scaleY = fullViewport ? frame.height / height : 1;
      e.controls.panSpeed = 1 / e.scaleY;
      e.controls.mouseButtons.LEFT = props.navigationMode === "pan" ? MOUSE.PAN : MOUSE.ROTATE;
      e.controls.touches.ONE = props.navigationMode === "pan" ? TOUCH.PAN : TOUCH.ROTATE;
      e.grid.visible = !!props.showGrid && !props.review;
      e.axes.visible = !!props.showAxes && !props.review;
      e.wireframe = !!props.wireframe && !props.review;
      e.renderer.setSize(width, height, false);
      lightSettings(e, props.light);
      e.renderer.setClearColor(
        props.saved?.background ?? "#e5e3df",
        (props.freeViewport && !fullViewport) || props.review || !hasDraftGeometry(props.draft) ? 0 : 1,
      );
      draw(e);
    }, [width, height, frame.width, frame.height, fullViewport, props.navigationMode, props.showGrid, props.showAxes, props.wireframe, props.light, props.review, props.saved, props.draft, props.freeViewport, version]);
    useImperativeHandle(
      ref,
      () => ({
        setProjection(mode) {
          const e = engine.current;
          const p = latest.current;
          if (!e?.ready || p.review || (e.camera instanceof PerspectiveCamera) === (mode === "perspective")) return;
          e.camera = switchProjection(e.camera, e.controls.target, p.fov);
          e.controls.object = e.camera;
          e.controls.update();
          draw(e);
          p.onProjectionChange?.(mode);
          p.onMove();
        },
        matchesCamera(saved) {
          const e = engine.current;
          if (!e) return true;
          if ((e.camera instanceof OrthographicCamera) !== (saved.projection === "orthographic")) return false;
          const tolerance = 1e-7 * Math.max(1, e.camera.position.distanceTo(e.controls.target));
          const near = (vector: Vector3, tuple: Vec3) => vector.distanceTo(new Vector3(...tuple)) <= tolerance;
          return near(e.camera.position, saved.position) && near(e.controls.target, saved.cameraTarget) &&
            (e.camera instanceof PerspectiveCamera ||
              Math.abs((e.camera.top - e.camera.bottom) / e.camera.zoom - saved.orthoHeight) <= tolerance);
        },
        fitModel() {
          frameModel();
        },
        setView(view) {
          frameModel(view);
        },
        captureReview() {
          return readReviewRender(
            engine.current,
            latest.current,
            1024,
            1,
            (canvas) => canvas.toDataURL("image/png"),
          );
        },
        captureInspectionView(view) {
          return readReviewRender(engine.current, latest.current, 1024, 1,
            canvas => canvas.toDataURL("image/png"), view);
        },
        capture(name, modelRevision, exact) {
          const e = engine.current,
            p = latest.current;
          if (
            !e?.ready ||
            e.loadedDraft !== p.draft ||
            e.fittedView !== p.viewIdentity ||
            p.review
          )
            throw new Error("emptyModel");
          const w = Math.max(1, Math.round(exact?.width ?? p.width)),
            h = Math.max(1, Math.round(exact?.height ?? p.height));
          if (
            Math.max(w, h) >
              Math.min(8192, e.renderer.capabilities.maxTextureSize) ||
            w * h > 16777216
          )
            throw new Error("imageBudget");
          const camera: CameraRecipe = exact ?? {
            ...createCameraRecipe(new Box3().setFromObject(e.root), w, h),
            name,
            modelRevision,
            position: e.camera.position.toArray() as Vec3,
            cameraTarget: e.controls.target.toArray() as Vec3,
            up: e.camera.up.toArray() as Vec3,
            near: e.camera.near,
            far: e.camera.far,
            light: p.light,
            background: p.saved?.background ?? "#e5e3df",
            fov: e.camera instanceof PerspectiveCamera ? e.camera.fov : p.fov,
            projection:
              e.camera instanceof PerspectiveCamera
                ? "perspective"
                : "orthographic",
            orthoHeight:
              e.camera instanceof OrthographicCamera
                ? (e.camera.top - e.camera.bottom) / e.camera.zoom
                : 1,
          };
          const r = e.renderer,
            oldSize = r.getSize(new Vector2()),
            dpr = r.getPixelRatio(),
            oldColor = r.getClearColor(new Color()),
            oldAlpha = r.getClearAlpha();
          try {
            r.setPixelRatio(1);
            r.setSize(w, h, false);
            const shootingCamera = restoreCamera(camera);
            lightSettings(e, camera.light);
            r.setClearColor(camera.background, 1);
            r.render(e.scene, shootingCamera);
            const rgbPng = r.domElement.toDataURL("image/png");
            r.setClearColor(0x000000, 0);
            r.render(e.scene, shootingCamera);
            const rgbaPng = r.domElement.toDataURL("image/png");
            return { camera, rgbPng, rgbaPng };
          } finally {
            r.setPixelRatio(dpr);
            r.setSize(oldSize.x, oldSize.y, false);
            r.setClearColor(oldColor, oldAlpha);
            lightSettings(e, p.light);
            draw(e);
          }
        },
      }),
      [],
    );
    function frameModel(preset?: ScenePreset) {
      const e = engine.current;
      if (!e?.ready || latest.current.review) return;
      const bounds = new Box3().setFromObject(e.root);
      const camera = e.camera;
      const dir = camera.position.clone().sub(e.controls.target).normalize();
      if (preset === "front") dir.set(0, 0, 1);
      if (preset === "rear") dir.set(0, 0, -1);
      if (preset === "left") dir.set(-1, 0, 0);
      if (preset === "bottom") dir.set(0, -1, 0.000001).normalize();
      if (preset === "side") dir.set(1, 0, 0);
      if (preset === "top") dir.set(0, 1, 0.000001).normalize();
      if (preset === "iso") dir.set(1, 1, 1).normalize();
      if (preset) camera.up.set(0, 1, 0);
      e.controls.target.copy(fitCameraToBounds(camera, bounds, dir));
      e.controls.update();
      draw(e);
      latest.current.onMove();
    }
    function keyboardOrbit(event: React.KeyboardEvent) {
      const e = engine.current;
      if (
        !e?.ready ||
        !e.controls.enabled ||
        ![
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "+",
          "=",
          "-",
        ].includes(event.key)
      )
        return;
      event.preventDefault();
      const offset = new Vector3().subVectors(
        e.camera.position,
        e.controls.target,
      );
      const spherical = new Spherical().setFromVector3(offset);
      if (event.key === "ArrowLeft") spherical.theta -= Math.PI / 12;
      if (event.key === "ArrowRight") spherical.theta += Math.PI / 12;
      if (event.key === "ArrowUp") spherical.phi -= Math.PI / 18;
      if (event.key === "ArrowDown") spherical.phi += Math.PI / 18;
      const zoom = event.key === "+" || event.key === "=" ? 0.9 : event.key === "-" ? 1.1 : 1;
      if (e.camera instanceof OrthographicCamera) {
        e.camera.zoom /= zoom;
        e.camera.updateProjectionMatrix();
      } else spherical.radius *= zoom;
      spherical.makeSafe();
      e.camera.position
        .copy(e.controls.target)
        .add(offset.setFromSpherical(spherical));
      e.controls.update();
      draw(e);
      props.onMove();
    }
    const readModelMask = useCallback(() => {
      const e = engine.current,
        p = latest.current;
      if (
        !e?.ready ||
        e.loadedDraft !== p.draft ||
        e.fittedView !== p.viewIdentity
      )
        return;
      return readReviewRender(e, p, DIFFERENCE_LIMIT, 0, (canvas) => {
        const copy = document.createElement("canvas");
        copy.width = canvas.width;
        copy.height = canvas.height;
        const ctx = copy.getContext("2d");
        if (!ctx) throw new Error("maskUnavailable");
        ctx.drawImage(canvas, 0, 0);
        return ctx.getImageData(0, 0, copy.width, copy.height);
      });
    }, [props.review, props.draft, props.viewIdentity, version]);
    const difference =
      props.review?.projection === "orthographic" && props.difference;
    const split = !!(props.review && props.compare);
    return (
      <div
        className={"model-stage-views" + (split ? " model-stage-split" : "")}
      >
        {split && props.review && (
          <figure
            className="model-view-pane"
            aria-label={props.words.referenceImage}
          >
            <figcaption>{props.words.referenceImage}</figcaption>
            <div className="model-view-shell">
              <div className="model-frame" style={{ width, height }}>
                <ReferenceImage
                  view={props.review}
                  opacity={1}
                  onError={props.onError}
                />
                {props.bandGuide && <ArmrestBand guide={props.bandGuide} sourceWidth={sourceSize[0]} sourceHeight={sourceSize[1]} editable/>}
              </div>
            </div>
          </figure>
        )}
        <figure
          className="model-view-pane"
          aria-label={split ? props.words.modelRender : undefined}
        >
          {split && <figcaption>{props.words.modelRender}</figcaption>}
          <div
            ref={shell}
            className="model-view-shell"
            role="group"
            aria-label={props.words.orbit}
            tabIndex={0}
            onKeyDown={keyboardOrbit}
          >
            <div
              className={"model-frame" + (fullViewport ? " model-full-viewport" : "") + (props.marking ? " marking" : "")}
              style={{ width, height }}
            >
              <div className="model-webgl" ref={host} />
              {fullViewport && props.showFrame !== false && (
                <div aria-hidden="true" className="model-output-frame" style={frame} />
              )}
              {props.review && difference && !renderError && (
                <DifferenceOverlay
                  view={props.review}
                  readModel={readModelMask}
                  words={props.words}
                />
              )}
              {props.review && !difference && !split && (
                <ReferenceImage
                  view={props.review}
                  opacity={props.opacity}
                  onError={props.onError}
                />
              )}
              {props.review &&
                !difference &&
                !split &&
                props.markers?.map(([x, y], i) => (
                  <span
                    className="model-anchor"
                    key={i}
                    style={{
                      left: (x / sourceSize[0]) * 100 + "%",
                      top: (y / sourceSize[1]) * 100 + "%",
                    }}
                  >
                    {i + 1}
                  </span>
                ))}
              {props.bandGuide && <ArmrestBand guide={props.bandGuide} sourceWidth={sourceSize[0]} sourceHeight={sourceSize[1]} editable={!split}/>}
              {renderError && (
                <p className="model-render-error" role="status">
                  {props.words[renderError as keyof ModelStrings] ??
                    renderError}
                </p>
              )}
            </div>
          </div>
          {difference && <DifferenceLegend words={props.words} />}
        </figure>
      </div>
    );
  },
);
