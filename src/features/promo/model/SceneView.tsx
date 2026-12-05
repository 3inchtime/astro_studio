import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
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
import { buildGeometry, disposeObject, orientedModel } from "./buildScene";
import { loadGlb } from "./modelAssets";
import { ReferenceImage } from "./ReferenceImage";
import type {
  CameraRecipe,
  ModelDraft,
  ReferenceView,
  Vec2,
  Vec3,
} from "./types";
import type { ModelStrings } from "./strings";

type Camera = OrthographicCamera | PerspectiveCamera;
interface Engine {
  renderer: WebGLRenderer;
  scene: Scene;
  root: Group;
  camera: Camera;
  controls: OrbitControls;
  ready: boolean;
  loadedDraft?: ModelDraft;
  fittedView?: object;
  groundOffset: number;
  studioEnvironment?: WebGLCubeRenderTarget;
  key: DirectionalLight;
  fill: HemisphereLight;
}
export interface SceneApi {
  capture: (
    name: string,
    modelRevision: string,
    exact?: CameraRecipe,
  ) => { camera: CameraRecipe; rgbaPng: string; rgbPng: string };
}
interface Props {
  draft: ModelDraft;
  width: number;
  height: number;
  review?: ReferenceView;
  opacity: number;
  light: CameraRecipe["light"];
  fov: number;
  saved?: CameraRecipe;
  poseKey: number;
  markers?: Vec2[];
  marking: boolean;
  onMark: (point: Vec2) => void;
  onSelect: (id: string) => void;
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
  engine.renderer.render(engine.scene, engine.camera);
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
    const sourceSize = props.review
      ? orientedSize(props.review)
      : [props.width, props.height];
    const fit = Math.min(
      size.width / sourceSize[0],
      size.height / sourceSize[1],
    );
    const width = Math.max(1, Math.round(sourceSize[0] * fit)),
      height = Math.max(1, Math.round(sourceSize[1] * fit));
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
      scene.add(root, key, fill);
      const controls = new OrbitControls(camera, renderer.domElement);
      const e: Engine = {
        scene,
        renderer,
        root,
        camera,
        controls,
        key,
        fill,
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
          p.onMark([x * w, y * h]);
          return;
        }
        const ray = new Raycaster();
        ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), e.camera);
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
      latest.current.readyChange(false);
      setRenderError("");
      for (const item of [...e.root.children]) {
        e.root.remove(item);
        disposeObject(item);
      }
      const build = async () => {
        const object = props.draft.source
          ? await loadGlb(props.draft.source)
          : buildGeometry(props.draft.parts);
        if (!active) {
          disposeObject(object);
          return;
        }
        const studioLighting =
          !!props.draft.source &&
          object.userData.astroStudioModel?.studioEnvironment !== false;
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
      const bounds = new Box3().setFromObject(e.root);
      const recipe =
        props.saved ?? createCameraRecipe(bounds, sourceSize[0], sourceSize[1]);
      let camera: Camera;
      if (props.review && props.review.projection !== "sketch") {
        const relativeScale =
          Math.max(bounds.getSize(new Vector3()).length(), 0.001) /
          Math.min(...orientedSize(props.review));
        camera = calibratedCamera(
          props.review,
          calibrate(props.review) ??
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
      e.camera = camera;
      e.controls.object = camera;
      e.controls.target.fromArray(recipe.cameraTarget);
      e.controls.enabled =
        !props.marking &&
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
      props.marking,
      props.fov,
      sourceSize[0],
      sourceSize[1],
    ]);
    useEffect(() => {
      const e = engine.current;
      if (!e) return;
      e.renderer.setSize(width, height, false);
      lightSettings(e, props.light);
      e.renderer.setClearColor(
        props.saved?.background ?? "#e5e3df",
        props.review ? 0 : 1,
      );
      draw(e);
    }, [width, height, props.light, props.review, props.saved, version]);
    useImperativeHandle(
      ref,
      () => ({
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
            const shootingCamera = exact ? restoreCamera(exact) : e.camera;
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
      if (event.key === "+" || event.key === "=") spherical.radius *= 0.9;
      if (event.key === "-") spherical.radius *= 1.1;
      spherical.makeSafe();
      e.camera.position
        .copy(e.controls.target)
        .add(offset.setFromSpherical(spherical));
      e.controls.update();
      draw(e);
      props.onMove();
    }
    return (
      <div
        ref={shell}
        className="model-view-shell"
        role="group"
        aria-label={props.words.orbit}
        tabIndex={0}
        onKeyDown={keyboardOrbit}
      >
        <div
          className={"model-frame" + (props.marking ? " marking" : "")}
          style={{ width, height }}
        >
          <div className="model-webgl" ref={host} />
          {props.review && (
            <ReferenceImage
              view={props.review}
              opacity={props.opacity}
              onError={props.onError}
            />
          )}
          {props.review &&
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
          {renderError && (
            <p className="model-render-error" role="status">
              {props.words[renderError as keyof ModelStrings] ?? renderError}
            </p>
          )}
        </div>
      </div>
    );
  },
);
