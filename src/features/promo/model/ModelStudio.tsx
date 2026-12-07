import { generateModelDraft } from "./generateModelDraft";
import { ModelOutput } from "./ModelOutput";
import { ProgramEditor } from "./ProgramEditor";
import { hasDraftGeometry, loadDraftGeometry } from "./draftGeometry";
import { disposeObject } from "./buildScene";
import { ModelComposer } from "./ModelComposer";
import { IconButton } from "../../../components/common/IconButton";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { Boxes, Camera, Check, CopyPlus, Download, Focus, Layers3, Maximize, Plus, ScanLine } from "lucide-react";
import { clearViewObservations, missingOrthographicView } from "./calibration";
import { pickReferenceImages } from "./modelAssets";
import { startsWithPlaceholder } from "./proposal";
import { SceneView, type SceneApi } from "./SceneView";
import { Numeric } from "./PartInspector";
import { modelStrings, type ModelStrings } from "./strings";
import { confirmDraft, createSubject, validateParts, type CameraRecipe, type CapturedView, type ModelDraft, type PromoSubject } from "./types";
import "./model.css";

interface Props {
  documentId: string;
  subject?: PromoSubject;
  servicePicker?: ReactNode;
  startInCamera?: boolean;
  onChange: (subject: PromoSubject, options?: { replace?: boolean }) => void;
  width: number;
  height: number;
  onCapture: (shot: CapturedView) => Promise<void> | void;
}
export default function ModelStudio({
  documentId,
  subject: stored,
  servicePicker,
  startInCamera,
  onChange,
  width,
  height,
  onCapture,
}: Props) {
  const { i18n } = useTranslation(),
    t = useMemo(() => modelStrings(i18n.language), [i18n.language]);
  const [initial] = useState(() => {
      const s = createSubject();
      s.draft.parts[0].name = t.box;
      return s;
    }),
    subject = stored ?? initial;
  const [outputText, setOutputText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [reviewDraft, setReviewDraft] = useState<ModelDraft>();
  const currentGeneration = useRef<AbortController | null>(null);
  useEffect(() => () => currentGeneration.current?.abort(), [documentId, subject]);
  const outputFrame = useRef<number | undefined>(undefined);
  const emptyDraft = useMemo(() => ({ ...createSubject().draft, parts: [] }), []);
  const initialCamera =
    startInCamera && subject.activeRevision
      ? [...subject.cameras]
          .reverse()
          .find(
            (camera) =>
              camera.modelRevision === subject.activeRevision &&
              camera.width === width &&
              camera.height === height,
          )
      : undefined;
  const [mode, setMode] = useState<"review" | "shoot">(
      startInCamera && subject.activeRevision ? "shoot" : "review",
    );
  const [poseId, setPoseId] = useState(initialCamera?.id ?? ""),
    [poseName, setPoseName] = useState(initialCamera?.name ?? "");
  const [fov, setFov] = useState(initialCamera?.fov ?? 36),
    [light, setLight] = useState<CameraRecipe["light"]>(
      initialCamera?.light ?? "studio",
    ),
    [poseKey, resetPose] = useState(0);
  const [dirtyPose, setDirtyPose] = useState(false);
  const [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [readyView, setReadyView] = useState<object>();
  const saved = subject.cameras.find((c) => c.id === poseId);
  const revision = subject.revisions.find(
    (r) => r.id === (saved?.modelRevision ?? subject.activeRevision),
  );
  const shooting = mode === "shoot";
  const scene = useRef<SceneApi>(null),
    mounted = useRef(true),
    live = useRef(subject);
  const inFlight = useRef(false);
  const editingInstructions = useRef(false);
  live.current = subject;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (outputFrame.current !== undefined) cancelAnimationFrame(outputFrame.current);
    };
  }, []);
  function commit(next: PromoSubject) {
    setError("");
    setStatus("");
    onChange(next);
  }
  function editDraft(draft: ModelDraft) {
    try {
      validateParts(draft.parts, subject.references);
      commit({ ...subject, draft, activeRevision: undefined });
      setPoseId("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const onError = useCallback((key: string) => setError(key), []);
  async function run<T>(work: () => Promise<T>, apply?: (result: T) => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    const snapshot = live.current;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const value = await work();
      if (mounted.current && snapshot === live.current) apply?.(value);
    } catch (e) {
      if (mounted.current && snapshot === live.current)
        setError(
          e instanceof Error
            ? e.message
            : typeof e === "string"
              ? e
              : JSON.stringify(e),
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function addRefs() {
    void run(pickReferenceImages, refs => {
      if (!refs.length) return;
      if (subject.references.length + refs.length > 8) throw new Error("referenceLimit");
      commit({ ...subject, activeRevision: undefined, references: [...subject.references, ...refs] });
    });
  }
  function choosePose(id: string) {
    setPoseId(id);
    setError("");
    setStatus("");
    setDirtyPose(false);
    const p = subject.cameras.find((x) => x.id === id);
    if (p) {
      setFov(p.fov);
      setLight(p.light);
      setPoseName(p.name);
    }
  }
  function saveCamera() {
    if (!revision || !scene.current) return;
    try {
      const { camera } = scene.current.capture(
        poseName.trim() || t.shoot + " " + (subject.cameras.length + 1),
        revision.id,
      );
      commit({ ...subject, cameras: [...subject.cameras, camera] });
      choosePose("");
      setPoseId(camera.id);
      setPoseName(camera.name);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const draft = shooting && revision ? revision.draft : reviewDraft ?? subject.draft;
  const savedPose = shooting ? saved : undefined;
  const viewIdentity = useMemo(
    () => ({}),
    [draft, shooting, savedPose, poseKey, width, height, fov],
  );
  const currentView = useRef(viewIdentity);
  currentView.current = viewIdentity;
  const notifyReady = useCallback(
    (available: boolean) => {
      if (currentView.current === viewIdentity)
        setReadyView(available ? viewIdentity : undefined);
    },
    [viewIdentity],
  );
  const ready = readyView === viewIdentity;
  const placeholder = startsWithPlaceholder(subject, t.box);
  const emptyViewport = !shooting && placeholder && !reviewDraft;
  const brief = subject.instruction ?? subject.features.join("\n");
  function writeInstruction(instruction: string) {
    onChange({ ...subject, instruction }, { replace: editingInstructions.current });
    editingInstructions.current = true;
  }
  function generateDraft(reviewOnly = false) {
    if (inFlight.current) return;
    setGenerating(true);
    setOutputText("");
    let received = "";
    const receive = (delta: string) => {
      if (!mounted.current || live.current !== subject) return;
      received += delta;
      if (outputFrame.current === undefined) {
        outputFrame.current = requestAnimationFrame(() => {
          outputFrame.current = undefined;
          setOutputText(received);
        });
      }
    };
    const controller = new AbortController();
    currentGeneration.current = controller;
    void run(() => generateModelDraft({
      documentId, subject, instruction: brief.trim() || t.generateDraft, fresh: placeholder, reviewOnly,
      signal: controller.signal, onOutput: receive, onDraft: next => {
        if (!controller.signal.aborted && mounted.current && live.current === subject) setReviewDraft(next);
      },
      onProgress: ({ round, stage, detail }) => {
        const phase = { critique: t.visualCritique, compare: t.visualCompare, kept: t.visualKept, rollback: t.visualRollback }[stage];
        const message = detail && (t[detail as keyof ModelStrings] ?? detail);
        receive("\n" + round + " · " + phase + (message ? " · " + message : ""));
      },
    }), ({ draft: next, review: result }) => {
      if (next !== subject.draft) editDraft(next);
      resetPose(v => v + 1);
      if (result) {
        const summary = t.visualSummary.replace("{n}", String(result.accepted));
        const detail = result.detail && (t[result.detail as keyof ModelStrings] ?? result.detail);
        const reason = result.stop === "error" ? t.visualError : result.stop === "stopped" ? t.visualStopped : "";
        const contacts = result.unresolvedContacts === undefined ? "" : t.contactCount.replace("{n}", String(result.unresolvedContacts));
        setStatus([summary, contacts, reason, detail].filter(Boolean).join(" · "));
      }
    }).finally(() => {
      currentGeneration.current = null;
      if (!mounted.current) return;
      setReviewDraft(undefined);
      if (outputFrame.current !== undefined) cancelAnimationFrame(outputFrame.current);
      outputFrame.current = undefined;
      setOutputText(received);
      setGenerating(false);
    });
  }
  const quality = subject.draft.unit === "mm" ? "mm" : t.relative;
  return (
    <section className="model-studio" data-workspace={shooting ? "shoot" : "compose"} data-empty={emptyViewport} aria-label={t.model}>
      <h2 className="sr-only">{t.model}</h2>
      <div className="model-stage-column">
        <div className="model-stage-toolbar">
          <strong className="model-stage-name">{shooting ? t.shoot : t.modelPreview}</strong>
          <div className="model-switch" role="group" aria-label={t.model}>
            <IconButton
              icon={ScanLine}
              label={t.review}
              size={15}
              aria-pressed={!shooting}
              onClick={() => {
                setMode("review");
              }}
            />
            <IconButton
              icon={Camera}
              label={t.shoot}
              size={15}
              aria-pressed={shooting}
              disabled={busy || (!subject.activeRevision && !subject.cameras.length)}
              onClick={() => {
                setMode("shoot");
              }}
            />
          </div>
          <button
            className="model-icon"
            title={t.fit}
            aria-label={t.fit}
            onClick={() => {
              choosePose("");
              resetPose((v) => v + 1);
            }}
          >
            <Maximize size={15} />
          </button>
        </div>
        <SceneView
          ref={scene}
          freeViewport={!shooting}
          draft={emptyViewport ? emptyDraft : draft}
          width={width}
          height={height}
          fov={fov}
          saved={savedPose}
          poseKey={poseKey}
          light={light}
          opacity={0.4}
          onMove={() => {
            if (shooting && saved) setDirtyPose(true);
          }}
          onError={onError}
          viewIdentity={viewIdentity}
          readyChange={notifyReady}
          words={t}
        />
        {emptyViewport && <div className="model-empty-guide" aria-hidden="true"><Boxes size={36} strokeWidth={1.1} /><span>{t.emptyStage}</span></div>}
        <div className="model-caption">
          <span>
            {shooting ? (saved?.name ?? t.newView) : subject.draft.program ? "Three.js" : t.model}
          </span>
          <span>{shooting ? width + " × " + height : quality}</span>
        </div>
        {!shooting && (generating || !!outputText) && <ModelOutput text={outputText} waiting={generating} words={t}
          onFinishReview={reviewDraft ? () => currentGeneration.current?.abort() : undefined} />}
        {error && (
          <p role="alert" className="model-alert">
            {t[error as keyof ModelStrings] ?? error}
          </p>
        )}
        {status && (
          <p role="status" className="model-status">
            {status}
          </p>
        )}
      </div>
      <div className="model-inspector" aria-busy={busy}>
        <div className="model-inspector-scroll">
          {!shooting && !subject.draft.source && <ModelComposer words={t} instruction={brief} references={subject.references} servicePicker={servicePicker}
            busy={busy} onInstruction={writeInstruction} onBlur={() => { editingInstructions.current = false; }}
            onAdd={addRefs} editing={!placeholder} onGenerate={() => generateDraft()}
            onReview={!placeholder && subject.references.length ? () => generateDraft(true) : undefined} onRemove={ref => {
              const next = clearViewObservations(subject.draft, ref.id);
              if (next.armrestReview?.viewId === ref.id) delete next.armrestReview;
              commit({ ...subject, draft: next, activeRevision: undefined, references: subject.references.filter(v => v.id !== ref.id) });
            }} />}
          {!shooting && subject.draft.program && (
            <ProgramEditor key={subject.draft.program} program={subject.draft.program} busy={busy} words={t}
              onApply={program => {
                const candidate = { ...subject.draft, program };
                void run(async () => disposeObject(await loadDraftGeometry(candidate)), () => editDraft(candidate));
              }} />
          )}
          {!shooting && subject.draft.source && <p className="model-source"><Layers3 size={14} />{subject.draft.source.name}</p>}
          {shooting && (
            <>
              <div className="model-section">
                <div className="model-section-title">
                  <h3>{t.pose}</h3>
                  <Focus size={16} />
                </div>
                <select
                  aria-label={t.pose}
                  value={poseId}
                  onChange={(e) => choosePose(e.target.value)}
                >
                  <option value="">{t.newView}</option>
                  {subject.cameras.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <label className="model-field">
                  <span>{t.name}</span>
                  <input
                    value={poseName}
                    onChange={(e) => setPoseName(e.target.value)}
                    placeholder={t.newView}
                  />
                </label>
                <Numeric
                  label={t.lens}
                  value={fov}
                  min={8}
                  max={110}
                  onValue={(v) => {
                    setFov(v);
                    setDirtyPose(true);
                  }}
                />
                <label className="model-field">
                  <span>{t.light}</span>
                  <select
                    value={light}
                    onChange={(e) => {
                      setLight(e.target.value as CameraRecipe["light"]);
                      setDirtyPose(true);
                    }}
                  >
                    {(["studio", "daylight", "evening"] as const).map((k) => (
                      <option key={k} value={k}>
                        {t[k]}
                      </option>
                    ))}
                  </select>
                </label>
                {revision && !revision.draft.sculpture && missingOrthographicView(revision.references) && (
                  <small>{t.missingSide}</small>
                )}
                {revision ? (
                  <p className="model-source">
                    <Layers3 size={14} />
                    {t.revision} {revision.name} ·{" "}
                    {revision.draft.source?.name ??
                      (revision.draft.program ? "Three.js" : revision.draft.parts.length + " " + t.parts)}
                  </p>
                ) : (
                  <p>{t.needRevision}</p>
                )}
                {revision && (
                  <IconButton
                    icon={Download}
                    label={t.exportGlb}
                    size={14}
                    disabled={busy}
                    onClick={() =>
                      void run(
                        async () => {
                          const { exportReviewedModel } =
                            await import("./exportModel");
                          return exportReviewedModel(revision);
                        },
                        (saved) => {
                          if (saved) setStatus(t.modelExported);
                        },
                      )
                    }
                  />
                )}
                {saved && !dirtyPose && (
                  <IconButton
                    icon={Plus}
                    label={t.save}
                    size={14}
                    disabled={!ready || !revision || busy}
                    onClick={saveCamera}
                  />
                )}
                {saved &&
                  subject.activeRevision &&
                  (saved.modelRevision !== subject.activeRevision ||
                    saved.width !== width ||
                    saved.height !== height) && (
                    <IconButton
                      icon={CopyPlus}
                      label={t.reuse}
                      onClick={() => {
                        const camera = {
                          ...saved,
                          id: crypto.randomUUID(),
                          modelRevision: subject.activeRevision!,
                          width,
                          height,
                        };
                        commit({
                          ...subject,
                          cameras: [...subject.cameras, camera],
                        });
                        setPoseId(camera.id);
                        setDirtyPose(false);
                      }}
                    />
                  )}
                {saved && dirtyPose && <small>{t.moved}</small>}
              </div>
            </>
          )}
        </div>
        {(shooting || !placeholder) && <div className="model-approval">
          {!shooting &&
            (subject.activeRevision ? (
              <IconButton showLabel
                icon={Camera}
                label={t.openCamera}
                size={16}
                className="model-primary"
                disabled={busy}
                onClick={() => {
                  setMode("shoot");
                }}
              />
            ) : (
              <IconButton showLabel
                icon={Check}
                label={t.confirm}
                size={16}
                className="model-primary"
                disabled={
                  !ready ||
                  busy ||
                  startsWithPlaceholder(subject, t.box) ||
                  !hasDraftGeometry(subject.draft)
                }
                onClick={() => {
                  try {
                    commit(confirmDraft(subject));
                    setPoseId("");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              />
            ))}
          {shooting &&
            (!saved || dirtyPose ? (
              <IconButton showLabel
                icon={Plus}
                label={t.save}
                size={14}
                className="model-primary"
                disabled={!ready || !revision || busy}
                onClick={saveCamera}
              />
            ) : (
              <IconButton showLabel
                icon={Camera}
                label={t.use}
                size={15}
                className="model-primary"
                disabled={
                  dirtyPose ||
                  !ready ||
                  busy ||
                  saved.width !== width ||
                  saved.height !== height
                }
                onClick={() =>
                  void run(
                    async () => {
                      if (!scene.current) throw new Error("emptyModel");
                      const shot = scene.current.capture(
                        saved.name,
                        saved.modelRevision,
                        saved,
                      );
                      await onCapture({
                        ...shot,
                        modelRevision: saved.modelRevision,
                      });
                    },
                    () => setStatus(t.captureDone),
                  )
                }
              />
            ))}
        </div>}
      </div>
    </section>
  );
}
