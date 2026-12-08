import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Camera, Focus, Hand, Orbit, RotateCcw, Scan, SlidersHorizontal, Upload } from "lucide-react";
import { useProductionCopy } from "../productionCopy";
import { useVariantEditor } from "../useVariantEditor";
import { savePromoImage } from "../commands";
import { findSlot } from "../generation";
import type { useCanvasDocumentSession } from "../../canvas/useCanvasDocumentSession";
import type { PromoVariant } from "../types";
import { generationErrorMessage } from "../../../lib/generationMessages";
import { toAssetUrl } from "../../../lib/desktop";
import { SceneView, type SceneApi } from "./SceneView";
import { cubeTransform } from "./viewportCamera";
import { pickGlb } from "./modelAssets";
import { attachModel, chooseView, frameModel } from "./viewerDocument";
import { createSubject } from "./types";
import { hasDraftGeometry } from "./draftGeometry";
import { modelStrings } from "./strings";
import "./model.css";
import "./modelViewer.css";

interface Props {
  session: ReturnType<typeof useCanvasDocumentSession>;
  documentId: string;
  variant: PromoVariant;
  initialCameraId?: string;
  onCapturedSource?: (path: string, cameraId: string) => void | Promise<void>;
}

export default function ModelDocumentEditor({ session, documentId, variant, initialCameraId, onCapturedSource }: Props) {
  const { t, i18n } = useTranslation();
  const words = modelStrings(i18n.language);
  const copy = useProductionCopy();
  const { current, patchedVariant } = useVariantEditor(session, documentId, variant, copy);
  const [empty] = useState(() => {
    const subject = createSubject();
    subject.draft.parts = [];
    return subject;
  });
  const subject = session.content.promo?.model ?? empty;
  const [cameraId, setCameraId] = useState<string | undefined>(() =>
    initialCameraId ?? (variant.modelRevision === subject.activeRevision ? variant.cameraRevision : undefined));
  const { draft, camera } = chooseView(subject, cameraId);
  const slot = findSlot(session.content, variant.slotId);
  const natural = [Math.max(1, Math.round(slot?.width ?? session.content.frame.width)),
    Math.max(1, Math.round(slot?.height ?? session.content.frame.height))];
  const [size, setSize] = useState(() => camera ? [camera.width, camera.height] : natural);
  const formats = new Map([[natural.join("×"), natural.join(" × ")], ["1024×1024", "1:1"],
    ["1024×1280", "4:5"], ["1920×1080", "16:9"], ["1080×1920", "9:16"]]);
  if (!formats.has(size.join("×"))) formats.set(size.join("×"), size.join(" × "));
  const cube = useRef<HTMLDivElement>(null);
  const scene = useRef<SceneApi>(null);
  const [poseKey, setPoseKey] = useState(0);
  const [navigationMode, setNavigationMode] = useState<"orbit" | "pan">("orbit");
  const [showFrame, setShowFrame] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [showAxes, setShowAxes] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const geometry = hasDraftGeometry(draft);
  const snapshot = variant.cameraRevision === cameraId ? variant.source : undefined;

  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(generationErrorMessage(cause) ?? t("canvas.saveStatus.error")); }
    finally { pending.current = false; setBusy(false); }
  }

  async function upload() {
    const before = current();
    const file = await pickGlb();
    if (!file) return;
    const doc = current();
    if (doc.promo?.model !== before.promo?.model) throw new Error(copy.mismatch);
    const model = attachModel(doc.promo?.model, file);
    if (!session.updateContent({ ...doc, promo: { ...doc.promo!, model } }, undefined, documentId))
      throw new Error(copy.mismatch);
    setCameraId(undefined);
    setReady(false);
  }

  async function publish() {
    const before = current();
    if (!scene.current || !ready) throw new Error("emptyModel");
    const shot = scene.current.capture(variant.label, subject.activeRevision ?? "draft");
    const model = frameModel(subject, draft, shot.camera);
    const camera = model.cameras[model.cameras.length - 1];
    const [source, foreground] = await Promise.all([
      savePromoImage(documentId, shot.rgbPng), savePromoImage(documentId, shot.rgbaPng),
    ]);
    if (current() !== before) throw new Error(copy.mismatch);
    await session.commitReviewedEdit(documentId, doc => {
      if ((doc.promo?.model !== before.promo?.model && JSON.stringify(doc.promo?.model) !== JSON.stringify(before.promo?.model)) ||
        doc.promo?.activeVariantId !== variant.id ||
        JSON.stringify(doc.promo.variants.find(item => item.id === variant.id)) !== JSON.stringify(variant))
        throw new Error(copy.mismatch);
      const next = patchedVariant(doc, { source, foreground, cameraRevision: camera.id, modelRevision: camera.modelRevision });
      return { ...next, promo: { ...next.promo, model } };
    });
    setCameraId(camera.id);
    await onCapturedSource?.(source.path, camera.id);
  }

  return <div className="model-viewer">
    <div className="model-viewer-tools">
      <button type="button" onClick={() => void run(upload)} disabled={busy}>
        <Upload size={16} />{words.uploadModel}
      </button>
      <span className="model-viewer-filename">{draft.source?.name ?? (geometry ? variant.label : "GLB · Three.js JSON")}</span>
      {geometry && <>
        <button type="button" title={words.showFrame} aria-label={words.showFrame} aria-pressed={showFrame}
          onClick={() => setShowFrame(!showFrame)}><Scan size={17} /></button>
        <select aria-label={t("generate.aspectRatioLabel")} value={size.join("×")} disabled={busy}
          onChange={e => setSize(e.target.value.split("×").map(Number))}>
          {Array.from(formats, ([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select>
        {camera && <button type="button" title={words.recallFrame} aria-label={words.recallFrame}
          disabled={busy || !ready} onClick={() => { setSize([camera.width, camera.height]); setPoseKey(key => key + 1); }}>
          <RotateCcw size={16} />
        </button>}
        <button type="button" className="promo-primary" disabled={busy || !ready} onClick={() => void run(publish)}>
          <Camera size={16} />{camera ? words.updateFrame : words.fixFrame}
        </button>
      </>}
    </div>
    {error && <p role="alert" className="promo-error">{words[error as keyof typeof words] ?? error}</p>}
    {geometry ? <>
      <div className="model-viewer-stage">
        <SceneView fullViewport onCameraOrientation={view => {
          if (cube.current) cube.current.style.transform = cubeTransform(view);
        }} showFrame={showFrame} navigationMode={navigationMode}
          showGrid={showGrid} showAxes={showAxes} wireframe={wireframe} ref={scene} draft={draft} width={size[0]} height={size[1]} saved={camera}
          fov={camera?.fov ?? 36} light={camera?.light ?? "studio"} opacity={1} poseKey={poseKey}
          onMove={() => {}} onError={setError} readyChange={setReady} words={words} />
        <div className="model-viewer-navigation">
          {([{ mode: "orbit", label: words.orbitMode, Icon: Orbit }, { mode: "pan", label: words.panMode, Icon: Hand }] as const)
            .map(({ mode, label, Icon }) => <button key={mode} type="button" title={label} aria-label={label}
              aria-pressed={navigationMode === mode} onClick={() => setNavigationMode(mode)}><Icon size={18} /></button>)}
          <button type="button" title={words.fit} aria-label={words.fit} disabled={!ready} onClick={() => scene.current?.fitModel()}>
            <Focus size={18} />
          </button>
          <details className="model-viewer-display" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }} onKeyDown={event => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }}>
            <summary title={words.displayOptions} aria-label={words.displayOptions}><SlidersHorizontal size={17} /></summary>
            <div className="model-viewer-display-options">
              <label><input type="checkbox" checked={showGrid} onChange={event => setShowGrid(event.target.checked)} />{words.floorGrid}</label>
              <label><input type="checkbox" checked={showAxes} onChange={event => setShowAxes(event.target.checked)} />{words.coordinateAxes}</label>
              <label><input type="checkbox" checked={wireframe} onChange={event => setWireframe(event.target.checked)} />{words.wireframe}</label>
            </div>
          </details>
        </div>
        <div className="model-viewer-cube">
          <div className="model-viewer-cube-body" ref={cube}>
          {([{ view: "front", axis: "Z", name: words.front }, { view: "side", axis: "X", name: words.right },
            { view: "top", axis: "Y", name: words.top }, { view: "bottom", axis: "−Y", name: words.bottom },
            { view: "rear", axis: "−Z", name: words.rear }, { view: "left", axis: "−X", name: words.left }] as const).map(({ view, axis, name }) =>
            <button type="button" key={view} className={`model-viewer-face face-${view}`} disabled={!ready}
              aria-label={name} title={name} onClick={() => scene.current?.setView(view)}>{axis}</button>)}
          </div>
          <button type="button" className="model-viewer-iso" disabled={!ready} aria-label={words.isometric}
            title={words.isometric} onClick={() => scene.current?.setView("iso")}><Box size={15} /></button>
        </div>
      </div>
      <footer className="model-viewer-footer">
        <span>{navigationMode === "pan" ? words.panHelp : words.browseHelp}</span>
        {snapshot && <img alt={words.recallFrame} src={toAssetUrl(snapshot.path)} />}
        <span>{size.join(" × ")}</span>
      </footer>
    </> : <div className="modeling-start"><Box size={64} strokeWidth={1} aria-hidden="true" />
      <button type="button" className="promo-primary" onClick={() => void run(upload)} disabled={busy}>{words.uploadModel}</button>
    </div>}
  </div>;
}
