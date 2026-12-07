import { generateModelDraft } from "./generateModelDraft";
import { SculpturePanel } from "./SculpturePanel";
import { readSculptureFiles, loadSculptureViews, registerSculptureFiles, type SculptureFiles } from "./sculptureFiles";
import { runSculptureHarness, type SculptureStep } from "./sculptureHarness";
import { ModelOutput } from "./ModelOutput";
import { ProgramEditor } from "./ProgramEditor";
import { hasDraftGeometry, loadDraftGeometry } from "./draftGeometry";
import { disposeObject } from "./buildScene";
import { ModelComposer } from "./ModelComposer";
import { InspectorSummary } from "../InspectorSummary";
import { IconButton } from "../../../components/common/IconButton";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { hasTauriRuntime, toAssetUrl } from "../../../lib/desktop";
import { useTranslation } from "react-i18next";
import {
  Boxes,
  Camera,
  Check,
  Columns2,
  CopyPlus,
  Crop,
  Crosshair,
  Diff,
  Download,
  FlipHorizontal2,
  Focus,
  Grid2X2,
  ImagePlus,
  Layers2,
  Layers3,
  ListChecks,
  LoaderCircle,
  Maximize,
  Plus,
  RotateCw,
  Ruler,
  ScanLine,
  SlidersHorizontal,
  Spline,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import {
  calibrate,
  clearViewObservations,
  cropFromPoints,
  fitPartToDrawing,
  missingOrthographicView,
  orientedSize,
  reviseTransform,
  chooseFitDimensions,
  fitDimensionConflicts,
} from "./calibration";
import { draftFromGlb, pickGlb, pickReferenceImages } from "./modelAssets";
import {
  makeHull,
  silhouetteMask,
  type HullSample,
  type AxisSources,
  type AxisConflict,
} from "./silhouette";
import { referenceCanvas } from "./ReferenceImage";
import {
  acceptProposedParts,
  proposeParts,
  startsWithPlaceholder,
} from "./proposal";
import MultiViewInspection from "./MultiViewInspection";
import type { InspectionFinding } from "./inspection";
import { inspectionStrings } from "./inspectionStrings";
import { SceneView, type SceneApi } from "./SceneView";
import { ReviewCorrection, useReviewCorrection } from "./ReviewCorrection";
import { ArmrestWidthReview, type ArmrestFrame } from "./ArmrestWidthReview";
import PartInspector, { Numeric } from "./PartInspector";
import { modelStrings, type ModelStrings } from "./strings";
import {
  confirmDraft,
  restoreModelRevision,
  fixedEvidence,
  hasConfirmedDirection,
  createReference,
  createSubject,
  validateParts,
  type Axis,
  type CameraRecipe,
  type CapturedView,
  type Direction,
  type ModelDraft,
  type ModelPart,
  type PromoSubject,
  type ReferenceView,
  type Vec2,
} from "./types";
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
type Mark = "ruler" | "origin" | "crop" | "fitPart";
const directions: Direction[] = [
  "front",
  "right",
  "top",
  "rear",
  "left",
  "plan",
];

function MeasurementChoice({
  axis,
  value,
  prompt,
  options,
  onChoose,
}: {
  axis: Axis;
  value?: string;
  prompt: string;
  options: { id: string; source: string; value: number; unit: string }[];
  onChoose: (id: string) => void;
}) {
  return (
    <label className="model-field">
      <span>
        {axis.toUpperCase()} · {prompt}
      </span>
      <select
        value={value ?? ""}
        onChange={(event) => onChoose(event.target.value)}
      >
        <option value="" disabled>
          {prompt}
        </option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.source} · {Number(o.value.toFixed(2))} {o.unit}
          </option>
        ))}
      </select>
    </label>
  );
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
  const [workspace, setWorkspace] = useState<"compose" | "sculpture" | "advanced">(
    subject.draft.source ? "advanced" : subject.draft.sculpture ? "sculpture" : "compose",
  );
  const advanced = workspace === "advanced";
  const [sculptureFiles, setSculptureFiles] = useState<SculptureFiles>();
  const [sculpturePreview, setSculpturePreview] = useState<{draft: ModelDraft; partId: string}>();
  const [sculptureSteps, setSculptureSteps] = useState<SculptureStep[]>([]);
  const [sculptureRunning, setSculptureRunning] = useState(false);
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
    ),
    [refId, setRefId] = useState(subject.references[0]?.id ?? ""),
    [selected, setSelected] = useState("");
  const [mark, setMark] = useState<Mark>(),
    [points, setPoints] = useState<Vec2[]>([]),
    [length, setLength] = useState(100);
  const [comparison, setComparison] = useState<
    "split" | "overlay" | "difference"
  >("split");
  const [armOpen, setArmOpen] = useState(false);
  const [pickedFinding, setPickedFinding] = useState<{
    documentId: string;
    subject: PromoSubject;
    finding: InspectionFinding;
  }>();
  const [armPreview, setArmPreview] = useState<{scope:object;frame:ArmrestFrame}>();
  const [opacity, setOpacity] = useState(0.4);
  const [freshProposal, setFreshProposal] = useState(() =>
    startsWithPlaceholder(subject, t.box),
  );
  const [partsProposal, setPartsProposal] = useState<ModelPart[]>([]),
    [accepted, setAccepted] = useState<string[]>([]);
  const [pendingFit, setPendingFit] = useState<{
      draft: ModelDraft;
      message: string;
      viewScales?: Record<string, number>;
      manual?: {
        previous: ModelPart;
        viewId: string;
        axes: Axis[];
        choices: Partial<Record<Axis, "previous" | "proposed">>;
      };
      hull?: {
        samples: HullSample[];
        sources: AxisSources;
        conflicts: AxisConflict[];
      };
    }>(),
    [poseId, setPoseId] = useState(initialCamera?.id ?? ""),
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
  const view = subject.references.find((r) => r.id === refId);
  const directionsReady = subject.references.every(hasConfirmedDirection);
  const part =
    subject.draft.parts.find((p) => p.id === selected) ??
    subject.draft.parts[0];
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
  useEffect(() => {
    setPartsProposal([]);
    setPendingFit(undefined);
    setSculpturePreview(undefined);
    setSculptureFiles(undefined);
    setSculptureSteps([]);
  }, [documentId, subject.draft, subject.references, subject.features]);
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
  function updateView(next: ReferenceView) {
    const previous = subject.references.find((ref) => ref.id === next.id);
    commit({
      ...subject,
      draft:
        previous && (previous.direction !== next.direction || previous.projection !== next.projection)
          ? clearViewObservations(subject.draft, next.id)
          : subject.draft,
      activeRevision: undefined,
      references: subject.references.map((v) => {
        const ref = v.id === next.id ? next : v;
        return ref.modelUnitsPerPixel === undefined
          ? ref
          : { ...ref, modelUnitsPerPixel: undefined };
      }),
    });
    setPoseId("");
  }
  const onError = useCallback((key: string) => setError(key), []);
  function beginMark(next: Mark) {
    setMark(next);
    setPoints([]);
    setError("");
    setPendingFit(undefined);
  }
  function selectView(id: string) {
    setArmOpen(false);
    setRefId(id);
    setMark(undefined);
    setPoints([]);
    setPendingFit(undefined);
  }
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
  function addRefs(suggested?: Direction) {
    void run(pickReferenceImages, (items) => {
      if (!items.length) return;
      if (!advanced && subject.references.length + items.length > 8) throw new Error("referenceLimit");
      // An explicitly requested missing plane can label a single unnamed file.
      const refs = items.map((item) =>
        items.length === 1 && item.direction === "unassigned" && suggested
          ? { ...item, direction: suggested }
          : item,
      );
      commit({
        ...subject,
        activeRevision: undefined,
        references: [...subject.references, ...refs],
      });
      setMode("review");
      selectView(refs[0].id);
    });
  }
  function markPoint(point: Vec2) {
    if (!view || !mark) return;
    if (mark === "origin") {
      updateView({ ...view, origin: point, originMarked: true });
      setMark(undefined);
      setPoints([]);
      return;
    }
    if (!points.length) {
      setPoints([point]);
      return;
    }
    const a = points[0];
    setMark(undefined);
    setPoints([]);
    try {
      if (mark === "ruler") {
        const v = { ...view, ruler: { a, b: point, length } };
        if (!calibrate(v)) throw new Error("invalidSize");
        updateView(v);
      } else if (mark === "crop") {
        updateView(
          reviseTransform(view, { crop: cropFromPoints(view, a, point) }),
        );
      } else if (part) {
        const draft = fitPartToDrawing(subject.draft, part.id, view, a, point);
        const conflicts = fitDimensionConflicts(subject.draft, draft, part.id);
        if (conflicts.length)
          setPendingFit({
            draft,
            message: part.name,
            manual: {
              previous: part,
              viewId: view.id,
              axes: conflicts,
              choices: {},
            },
          });
        else editDraft(draft);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function acceptProposal() {
    const received = partsProposal.filter((p) => accepted.includes(p.id));
    try {
      const next = acceptProposedParts(subject, received, freshProposal);
      editDraft(next);
      setSelected(received[0]?.id ?? "");
      setFreshProposal(false);
    } catch (e) {
      onError((e as Error).message);
    }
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
  const review =
    advanced && !shooting && view && hasConfirmedDirection(view) ? view : undefined;
  const armFront = review?.projection === "orthographic" && review.direction === "front" ? review :
    subject.references.find(r=>r.direction==="front" && r.projection==="orthographic" && hasConfirmedDirection(r));
  const canReviewArms = !!armFront && !subject.draft.source && subject.draft.parts.some(p=>p.kind==="tube");
  const armActive = armOpen && canReviewArms && !!review && review === armFront && !mark;
  const armScope = useMemo(()=>({}),[documentId,subject,view,part,armActive]);
  const armFrame = armActive && armPreview?.scope===armScope ? armPreview.frame : undefined;
  const setArmFrame = useCallback((frame:ArmrestFrame)=>setArmPreview({scope:armScope,frame}),[armScope]);
  const finding =
    pickedFinding?.documentId === documentId &&
    pickedFinding.subject === subject &&
    pickedFinding.finding.partId === part?.id &&
    pickedFinding.finding.viewId === review?.id &&
    !mark &&
    !armActive
      ? pickedFinding.finding
      : undefined;
  useEffect(() => {
    if (pickedFinding && !finding) setPickedFinding(undefined);
  }, [finding, pickedFinding]);
  const correction = useReviewCorrection(
    documentId,
    subject,
    part,
    mark || armActive ? undefined : review,
    poseKey,
    finding,
  );
  useEffect(() => {
    if (correction.proposal || armFrame?.draft)
      setComparison((current) => (current === "overlay" ? "split" : current));
  }, [correction.proposal, armFrame?.draft]);
  const displayMode = mark
    ? "overlay"
    : comparison === "difference" && view?.projection !== "orthographic"
      ? "split"
      : comparison;
  const draft =
    shooting && revision
      ? revision.draft
      : (sculpturePreview?.draft ?? armFrame?.draft ?? correction.proposal?.draft ?? subject.draft);
  const savedPose = shooting ? saved : undefined;
  const viewIdentity = useMemo(
    () => ({}),
    [draft, shooting, review, savedPose, poseKey, width, height, fov],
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
  const evidence = view?.ruler ? [view.ruler.a, view.ruler.b] : [];
  function referenceName(ref: ReferenceView, index: number) {
    const path = ref.image.path;
    return (
      ref.image.name ||
      (!/^(data|blob):/i.test(path) && path.split(/[\\/]/).pop()) ||
      t.reference + " " + (index + 1)
    );
  }
  function viewLabel(id?: string) {
    const index = subject.references.findIndex((v) => v.id === id);
    if (index < 0) return t.measured;
    const ref = subject.references[index];
    return [referenceName(ref, index), t[ref.direction], ref.level]
      .filter(Boolean)
      .join(" · ");
  }
  function previewHull(
    samples: HullSample[],
    sources: AxisSources = {},
  ) {
    const result=makeHull(samples,t.hull,sources);
    const parts=[result.part], dimensions=result.part.dimensions;
    setPendingFit({
      draft: { ...createSubject().draft, parts, unit: result.unit },
      viewScales: result.viewScales,
      hull: { samples, sources, conflicts: result.conflicts },
      message:
        t.hullPreview +
        " · " +
        dimensions.map((d) => Number(d.toFixed(2))).join(" × ") +
        " " +
        (result.unit === "mm" ? "mm" : t.relative),
    });
  }
  const supplement = missingOrthographicView(subject.references);
  function localHull() {
    void run(
      async () => {
        const samples = [];
        const orthographic = subject.references.filter(
          (r) => r.projection === "orthographic",
        );
        for (const ref of orthographic.length
          ? orthographic
          : subject.references.slice(0, 1)) {
          const canvas = await referenceCanvas(ref, 192);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("missingReference");
          samples.push({
            view: ref,
            mask: silhouetteMask(
              ctx.getImageData(0, 0, canvas.width, canvas.height),
            ),
          });
        }
        return samples;
      },
      (samples) => previewHull(samples),
    );
  }
  const manual = pendingFit?.manual,
    hull = pendingFit?.hull;
  const unresolved =
    manual?.axes.some((axis) => !manual.choices[axis]) ||
    hull?.conflicts.some(({ axis }) => !hull.sources[axis]);
  const proposalActive = partsProposal.length > 0;
  const pendingReview =
    !!sculpturePreview || !!pendingFit || proposalActive || !!armFrame?.draft || !!armFrame?.busy ||
    !!correction.proposal || correction.busy;
  const simple = !shooting && workspace === "compose" && !subject.draft.source;
  const sculpting = !shooting && workspace === "sculpture" && !subject.draft.source;
  const placeholder = startsWithPlaceholder(subject, t.box);
  const emptyViewport = (simple || sculpting) && placeholder && !reviewDraft && !sculpturePreview;
  const brief = subject.instruction ?? subject.features.join("\n");
  function writeInstruction(instruction: string) {
    onChange({ ...subject, instruction }, { replace: editingInstructions.current });
    editingInstructions.current = true;
    setPartsProposal([]);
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
      selectView("");
      setFreshProposal(false);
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
  function previewSculpture() {
    const saved = subject.draft.sculpture;
    if (inFlight.current || (!sculptureFiles && !saved)) return;
    const controller = new AbortController();
    currentGeneration.current = controller;
    setSculptureRunning(true);
    setSculptureSteps([]);
    void run(async () => {
      const views = sculptureFiles?.views ?? await loadSculptureViews(saved!);
      const frame = sculptureFiles?.frame ?? saved!.frame;
      const previous = subject.draft.parts.find(p => p.id === saved?.partId);
      const color = previous && fixedEvidence(previous.parameterEvidence.color) ? previous.color : undefined;
      try {
        return await runSculptureHarness(views, frame, {color, signal: controller.signal, onProgress: step => {
          if (!controller.signal.aborted && mounted.current && live.current === subject)
            setSculptureSteps(steps => [...steps, step]);
        }});
      } catch (cause) {
        if (!controller.signal.aborted) throw cause;
      }
    }, result => {
      if (!result || controller.signal.aborted) { setSculptureSteps([]); return; }
      const previous = subject.draft.parts.find(p => p.id === saved?.partId);
      const part = {...result.part, name: previous?.name ?? t.sculpture, id: previous?.id ?? result.part.id,
        parentId: previous?.parentId,
        evidence: previous && fixedEvidence(previous.evidence) ? previous.evidence : result.part.evidence};
      const merged = acceptProposedParts(subject, [part], placeholder);
      // A new registered sculpture keeps its camera frame, including its height above the floor.
      const next = {...subject.draft, parts: merged.parts, grounded: placeholder ? false : subject.draft.grounded};
      setSculptureSteps(result.steps);
      setSculpturePreview({draft: next, partId: part.id});
    }).finally(() => {
      if (currentGeneration.current === controller) currentGeneration.current = null;
      if (mounted.current) setSculptureRunning(false);
    });
  }
  function applySculpture() {
    if (!sculpturePreview) return;
    const {draft: next, partId} = sculpturePreview;
    void run(async () => sculptureFiles
      ? registerSculptureFiles(documentId, sculptureFiles, partId)
      : {...subject.draft.sculpture!, partId},
    registration => {
      editDraft({...next, sculpture: registration});
      setSelected(partId);
    });
  }
  const quality = subject.draft.unit === "mm" ? "mm" : t.relative;
  return (
    <section className="model-studio" data-workspace={simple ? "compose" : "edit"} data-empty={emptyViewport} aria-label={t.model}>
      <h2 className="sr-only">{t.model}</h2>
      <div className="model-stage-column">
        <div className="model-stage-toolbar">
          <div className="model-switch" role="group" aria-label={t.model}>
            <IconButton
              icon={ScanLine}
              label={t.review}
              size={15}
              aria-pressed={!shooting}
              onClick={() => {
                setMode("review");
                setMark(undefined);
              }}
            />
            <IconButton
              icon={Camera}
              label={t.shoot}
              size={15}
              aria-pressed={shooting}
              disabled={pendingReview || busy || (!subject.activeRevision && !subject.cameras.length)}
              onClick={() => {
                setMode("shoot");
                setMark(undefined);
              }}
            />
          </div>
          <button
            className="model-icon"
            title={t.fit}
            aria-label={t.fit}
            onClick={() => {
              selectView("");
              choosePose("");
              resetPose((v) => v + 1);
            }}
          >
            <Maximize size={15} />
          </button>
        </div>
        <SceneView
          ref={scene}
          draft={emptyViewport ? emptyDraft : (simple && reviewDraft) || draft}
          width={width}
          height={height}
          review={review}
          reviewBase={subject.draft}
          compare={displayMode === "split"}
          difference={displayMode === "difference"}
          bandGuide={armFrame?.guide}
          lockOrbit={!!(correction.busy || correction.proposal)}
          opacity={opacity}
          light={light}
          fov={fov}
          saved={savedPose}
          poseKey={poseKey}
          markers={mark ? points : evidence}
          marking={!!mark}
          onMark={markPoint}
          onSelect={setSelected}
          onMove={() => {
            if (shooting && saved) setDirtyPose(true);
          }}
          onError={onError}
          viewIdentity={viewIdentity}
          readyChange={notifyReady}
          words={t}
        />
        <div className="model-caption">
          <span>
            {mark
              ? t.mark
              : shooting
                ? (saved?.name ?? t.newView)
                : simple || sculpting ? t.modelPreview : view
                  ? t[view.direction]
                  : t.none}
          </span>
          <span>
            {shooting
              ? width + " × " + height
              : advanced && view
                ? orientedSize(view).join(" × ")
                : quality}
          </span>
        </div>
        {simple && <ModelOutput text={outputText} waiting={generating} words={t}
          onFinishReview={reviewDraft ? () => currentGeneration.current?.abort() : undefined} />}
        {!shooting && view && review && (
          <>
            <div className="model-review-toolbar">
              <div className="model-switch" role="group" aria-label={t.review}>
                <IconButton
                  icon={Columns2}
                  label={t.sideBySide}
                  aria-pressed={displayMode === "split"}
                  disabled={!!mark}
                  onClick={() => setComparison("split")}
                />
                <IconButton
                  icon={Layers2}
                  label={t.overlayView}
                  aria-pressed={displayMode === "overlay"}
                  onClick={() => setComparison("overlay")}
                />
                {view.projection === "orthographic" && (
                  <IconButton
                    icon={Diff}
                    label={t.differenceView}
                    aria-pressed={displayMode === "difference"}
                    disabled={!!mark}
                    onClick={() => setComparison("difference")}
                  />
                )}
              </div>
              {displayMode === "overlay" && (
                <label className="model-overlay">
                  {t.overlay}
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step=".02"
                    value={opacity}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                  />
                </label>
              )}
            </div>
            {canReviewArms && !mark && (
              <IconButton
                icon={Ruler}
                label={t.armrestWidth}
                size={14}
                className="model-arm-open"
                aria-pressed={armActive}
                onClick={() => {
                  if (!armActive && armFront !== view) selectView(armFront!.id);
                  setArmOpen(!armActive);
                  if (!armActive) setComparison("split");
                }}
              />
            )}
            {armActive && part && <ArmrestWidthReview
              key={documentId + view.id + part.id}
              documentId={documentId} scope={armScope} selected={part} draft={subject.draft} view={view}
              ready={ready && !busy} words={t} onFrame={setArmFrame} apply={editDraft}
              capture={()=>{if(!scene.current)throw new Error("emptyModel");return scene.current.captureReview();}}
            />}
            {part && !subject.draft.source && !mark && !armActive && (
              <ReviewCorrection
                key={part.id + view.id}
                words={t}
                part={part}
                view={view}
                unit={subject.draft.unit}
                ready={ready && !busy}
                review={correction}
                finding={finding}
                clearFinding={{
                  label: inspectionStrings(i18n.language).clearFinding,
                  action: () => setPickedFinding(undefined),
                }}
                onSuggest={() =>
                  void correction.suggest(() => {
                    if (!scene.current) throw new Error("emptyModel");
                    return scene.current.captureReview();
                  })
                }
                onApply={editDraft}
              />
            )}
          </>
        )}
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
          {!shooting && !subject.draft.source && <div className="model-workflow-switch" role="group" aria-label={t.model} data-mode={workspace}>
            <button type="button" aria-pressed={simple} disabled={pendingReview || busy}
              onClick={() => { setWorkspace("compose"); setMark(undefined); setArmOpen(false); }}>
              <WandSparkles size={15} />LLM
            </button>
            <button type="button" aria-pressed={sculpting} disabled={pendingReview || busy || !!subject.draft.program}
              onClick={() => { setWorkspace("sculpture"); selectView(""); setArmOpen(false); }}>
              <ScanLine size={15} />{t.sculpture}
            </button>
            <button type="button" aria-pressed={advanced} disabled={pendingReview || busy}
              onClick={() => setWorkspace("advanced")}><SlidersHorizontal size={15} />{t.advancedModel}</button>
          </div>}
          {simple && <ModelComposer words={t} instruction={brief} references={subject.references} servicePicker={servicePicker}
            busy={busy} onInstruction={writeInstruction} onBlur={() => { editingInstructions.current = false; }}
            onAdd={() => addRefs()} onGenerate={() => generateDraft()}
            onReview={!placeholder && subject.references.length ? () => generateDraft(true) : undefined} onRemove={ref => {
              const next = clearViewObservations(subject.draft, ref.id);
              if (next.armrestReview?.viewId === ref.id) delete next.armrestReview;
              commit({ ...subject, draft: next, activeRevision: undefined, references: subject.references.filter(v => v.id !== ref.id) });
              if (view?.id === ref.id) selectView("");
            }} />}
          {!shooting && subject.draft.program && (
            <ProgramEditor key={subject.draft.program} program={subject.draft.program} busy={busy} words={t}
              onApply={program => {
                const candidate = { ...subject.draft, program };
                void run(async () => disposeObject(await loadDraftGeometry(candidate)), () => editDraft(candidate));
              }} />
          )}
          {sculpting && <SculpturePanel words={t} files={sculptureFiles} saved={subject.draft.sculpture}
            steps={sculptureSteps} busy={busy} running={sculptureRunning} preview={!!sculpturePreview} ready={ready}
            onFiles={files => void run(() => readSculptureFiles(files), result => {
              setSculptureFiles(result); setSculptureSteps([]);
            })}
            onRun={previewSculpture} onStop={() => currentGeneration.current?.abort()} onApply={applySculpture}
            onDiscard={() => { setSculpturePreview(undefined); setSculptureSteps([]); }} />}
          {!shooting && !simple && (!sculpting || hasTauriRuntime()) && servicePicker && <div className="model-section">{servicePicker}</div>}
          {simple || sculpting ? null : !shooting ? (
            <>
              <div className="model-section">
                <div className="model-section-title">
                  <h3>{t.references}</h3>
                  <IconButton icon={ImagePlus} label={t.add} size={15} disabled={busy} onClick={() => addRefs()} />
                </div>
                {subject.references.length > 0 && (
                  <ul className="model-reference-list">
                    {subject.references.map((ref, index) => {
                      const name = referenceName(ref, index);
                      return (
                        <li key={ref.id}>
                          <label className="model-reference-name">
                            <button
                              type="button"
                              aria-label={name}
                              aria-pressed={view?.id === ref.id}
                              onClick={() => selectView(ref.id)}
                              title={name}
                            >
                              <img src={toAssetUrl(ref.image.path)} alt="" />
                            </button>
                            <span>{name}</span>
                          </label>
                          <select
                            aria-label={t.reference + " · " + name}
                            value={ref.direction}
                            onChange={(e) => {
                              selectView(ref.id);
                              updateView({
                                ...ref,
                                direction: e.target
                                  .value as ReferenceView["direction"],
                                directionConfirmed: false,
                              });
                            }}
                          >
                            <option value="unassigned">{t.unassigned}</option>
                            {directions.map((d) => (
                              <option key={d} value={d}>
                                {t[d]}
                              </option>
                            ))}
                          </select>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {!directionsReady && (
                  <IconButton
                    icon={Check}
                    label={t.confirmDirections}
                    size={14}
                    disabled={
                      busy ||
                      subject.references.some(
                        (ref) => ref.direction === "unassigned",
                      )
                    }
                    onClick={() =>
                      commit({
                        ...subject,
                        references: subject.references.map((ref) => ({
                          ...ref,
                          directionConfirmed: true,
                        })),
                      })
                    }
                  />
                )}
                {supplement && (
                  <div className="model-supplement">
                    <small>{t.missingSide}</small>
                    <IconButton icon={ImagePlus} label={t.supplement + " · " + t[supplement]} size={14} disabled={busy} onClick={() => addRefs(supplement)} />
                  </div>
                )}
                {view && hasConfirmedDirection(view) && (
                  <>
                    <div className="model-inline">
                      <label>
                        <input
                          type="checkbox"
                          checked={view.projection === "sketch"}
                          onChange={(e) => {
                            updateView({
                              ...view,
                              projection: e.target.checked
                                ? "sketch"
                                : "orthographic",
                            });
                            setMark(undefined);
                          }}
                        />
                        {t.sketch}
                      </label>
                    </div>
                    {view.direction === "plan" && (
                      <label className="model-field">
                        <span>{t.level}</span>
                        <input
                          value={view.level}
                          onChange={(e) =>
                            updateView({ ...view, level: e.target.value })
                          }
                        />
                      </label>
                    )}
                    <div className="model-inline">
                      <IconButton
                        icon={RotateCw}
                        label={t.rotate}
                        onClick={() =>
                          updateView(
                            reviseTransform(view, {
                              quarterTurns: (view.quarterTurns + 1) % 4,
                            }),
                          )
                        }
                      />
                      <IconButton
                        icon={FlipHorizontal2}
                        label={t.mirror}
                        aria-pressed={view.mirrored}
                        onClick={() =>
                          updateView(
                            reviseTransform(view, { mirrored: !view.mirrored }),
                          )
                        }
                      />
                      <IconButton
                        icon={Crop}
                        label={t.crop}
                        aria-pressed={mark === "crop"}
                        onClick={() => beginMark("crop")}
                      />
                      {view.sourceSize && (
                        <IconButton
                          icon={Grid2X2}
                          label={t.sheetView}
                          onClick={() => {
                            const next = createReference(
                              "unassigned",
                              view.image,
                              ...view.sourceSize!,
                            );
                            commit({
                              ...subject,
                              activeRevision: undefined,
                              references: [...subject.references, next],
                            });
                            selectView(next.id);
                          }}
                        />
                      )}
                    </div>
                    {view.projection === "orthographic" && (
                      <>
                        <Numeric
                          label={t.length}
                          value={view.ruler?.length ?? length}
                          min={0.00001}
                          onValue={(v) => {
                            setLength(v);
                            if (view.ruler)
                              updateView({
                                ...view,
                                ruler: { ...view.ruler, length: v },
                              });
                          }}
                        />
                        <div className="model-inline">
                          <IconButton
                            icon={Ruler}
                            label={t.calibrate}
                            size={14}
                            aria-pressed={mark === "ruler"}
                            onClick={() => {
                              setLength(view.ruler?.length ?? length);
                              beginMark("ruler");
                            }}
                          />
                          <IconButton
                            icon={Crosshair}
                            label={t.origin}
                            aria-pressed={mark === "origin"}
                            onClick={() => beginMark("origin")}
                          />
                          {part && !subject.draft.source && (
                            <IconButton
                              icon={part.kind === "tube" ? Spline : Focus}
                              label={part.kind === "tube"
                                ? t.fitTubeCenterline
                                : t.fitPart}
                              aria-pressed={mark === "fitPart"}
                              onClick={() => beginMark("fitPart")}
                            />
                          )}
                        </div>
                        <small>
                          {calibrate(view)
                            ? Number(calibrate(view)!.toFixed(4)) + " mm/px"
                            : view.modelUnitsPerPixel &&
                                subject.draft.unit === "mm"
                              ? Number(view.modelUnitsPerPixel.toFixed(4)) +
                                " mm/px · " +
                                t.transferred
                              : t.relative}
                        </small>
                      </>
                    )}
                  </>
                )}
              </div>
              <div className="model-section">
                <div className="model-section-title">
                  <h3>{t.choose}</h3>
                  <IconButton
                    icon={Upload}
                    label={t.importGlb}
                    size={14}
                    disabled={busy}
                    onClick={() =>
                      void run(pickGlb, (source) => {
                        if (source) {
                          editDraft(draftFromGlb(source));
                          selectView("");
                        }
                      })
                    }
                  />
                </div>
                {!subject.draft.program && subject.references.length > 0 && (
                  <IconButton
                    icon={ScanLine}
                    label={t.hull}
                    size={14}
                    disabled={busy || !directionsReady}
                    onClick={() => localHull()}
                  />
                )}
                {pendingFit && (
                  <div className="model-fit-result">
                    <small>{pendingFit.message}</small>
                    {manual?.axes.map((axis) => {
                      const index = ["x", "y", "z"].indexOf(axis);
                      const old = manual.previous,
                        next = pendingFit.draft.parts.find(
                          (p) => p.id === old.id,
                        )!;
                      const previousView = old.axisEvidence?.[axis]?.viewId;
                      const unit =
                        pendingFit.draft.unit === "mm" ? "mm" : t.relative;
                      return (
                        <MeasurementChoice
                          key={axis}
                          axis={axis}
                          prompt={t.resolveMeasure}
                          value={manual.choices[axis]}
                          options={[
                            {
                              id: "previous",
                              source: previousView
                                ? viewLabel(previousView)
                                : t.user,
                              value: old.dimensions[index],
                              unit,
                            },
                            {
                              id: "proposed",
                              source: viewLabel(manual.viewId),
                              value: next.dimensions[index],
                              unit,
                            },
                          ]}
                          onChoose={(id) =>
                            setPendingFit({
                              ...pendingFit,
                              manual: {
                                ...manual,
                                choices: {
                                  ...manual.choices,
                                  [axis]:
                                    id === "previous" ? "previous" : "proposed",
                                },
                              },
                            })
                          }
                        />
                      );
                    })}
                    {hull?.conflicts.map(({ axis, readings }) => (
                      <MeasurementChoice
                        key={axis}
                        axis={axis}
                        prompt={t.resolveMeasure}
                        value={hull.sources[axis]}
                        options={readings.map((r) => ({
                          id: r.viewId,
                          source: viewLabel(r.viewId),
                          value: r.value,
                          unit: "mm",
                        }))}
                        onChoose={(id) =>
                          previewHull(
                            hull.samples,
                            {
                              ...hull.sources,
                              [axis]: id,
                            },
                          )
                        }
                      />
                    ))}
                    <IconButton
                      icon={Check}
                      label={t.accept}
                      size={14}
                      disabled={unresolved}
                      onClick={() => {
                        commit({
                          ...subject,
                          draft: manual
                            ? chooseFitDimensions(
                                pendingFit.draft,
                                manual.previous,
                                manual.axes.filter(
                                  (axis) => manual.choices[axis] === "previous",
                                ),
                              )
                            : pendingFit.draft,
                          activeRevision: undefined,
                          references: subject.references.map((v) =>
                            pendingFit.viewScales?.[v.id]
                              ? {
                                  ...v,
                                  modelUnitsPerPixel:
                                    pendingFit.viewScales[v.id],
                                }
                              : v,
                          ),
                        });
                        setPoseId("");
                        setSelected(
                          manual?.previous.id ??
                            pendingFit.draft.parts[0]?.id ??
                            "",
                        );
                        setMark(undefined);
                        setFreshProposal(false);
                      }}
                    />
                    <IconButton icon={X} label={t.cancelCorrection} onClick={() => setPendingFit(undefined)} />
                  </div>
                )}
                {subject.draft.source && (
                  <p className="model-source">{subject.draft.source.name}</p>
                )}
              </div>
              {!subject.draft.source && subject.references.length > 0 && subject.draft.parts.length > 0 && (
                <MultiViewInspection documentId={documentId} subject={subject}
                  language={i18n.language} ready={ready && !busy && draft === subject.draft && !mark}
                  captureView={reference => {
                    if (!scene.current || draft !== subject.draft) throw new Error("emptyModel");
                    return scene.current.captureInspectionView(reference);
                  }}
                  onSelect={selectedFinding => {
                    selectView(selectedFinding.viewId);
                    setSelected(selectedFinding.partId);
                    setPickedFinding({documentId,subject,finding:selectedFinding});
                    setComparison("split");
                  }}
                />
              )}
              {!subject.draft.source && !subject.draft.program && (
                <PartInspector
                  draft={subject.draft}
                  parts={subject.draft.parts}
                  active={selected}
                  setActive={setSelected}
                  words={t}
                  referenceId={review?.id}
                  hideTextReview={armActive}
                  onPreviewChange={
                    review && !mark ? correction.preview : undefined
                  }
                  onParts={(parts) => editDraft({ ...subject.draft, parts })}
                  onError={onError}
                />
              )}
              {!subject.draft.program && <details className="model-section model-details">
                <InspectorSummary icon={ListChecks} label={t.instructions} />
                <label className="model-inline">
                  <input
                    type="checkbox"
                    checked={freshProposal}
                    disabled={busy}
                    onChange={(event) => {
                      setFreshProposal(event.target.checked);
                      setPartsProposal([]);
                    }}
                  />
                  {t.newReferenceDraft}
                </label>
                <textarea
                  rows={2}
                  aria-label={t.instructions}
                  value={subject.instruction ?? ""}
                  onBlur={() => {
                    editingInstructions.current = false;
                  }}
                  onChange={e => writeInstruction(e.target.value)}
                />
                <small>{t.instructionSavedWithDocument}</small>
                <IconButton
                  icon={busy ? LoaderCircle : WandSparkles}
                  label={busy ? t.pending : t.propose}
                  disabled={
                    busy || !subject.references.length || !directionsReady
                  }
                  onClick={() =>
                    void run(
                      () =>
                        proposeParts(
                          subject,
                          documentId,
                          subject.instruction || t.drawing,
                          freshProposal,
                        ),
                      (list) => {
                        setPartsProposal(list);
                        setAccepted(list.map((p) => p.id));
                      },
                    )
                  }
                />
                {proposalActive && (
                  <>
                    <div className="model-parts">
                      {partsProposal.map((p) => (
                        <label key={p.id}>
                          <input
                            type="checkbox"
                            checked={accepted.includes(p.id)}
                            onChange={(e) =>
                              setAccepted(
                                e.target.checked
                                  ? [...accepted, p.id]
                                  : accepted.filter((id) => id !== p.id),
                              )
                            }
                          />
                          {p.name} · {t[p.evidence.kind]}
                        </label>
                      ))}
                    </div>
                    <IconButton
                      icon={Check}
                      label={t.accept}
                      onClick={acceptProposal}
                      disabled={!accepted.length}
                    />
                    <IconButton icon={X} label={t.cancelCorrection} onClick={() => setPartsProposal([])} />
                  </>
                )}
              </details>}
              <details className="model-section model-details">
                <InspectorSummary icon={Boxes} label={t.features} />
                <textarea
                  aria-label={t.features}
                  rows={3}
                  defaultValue={subject.features.join("\n")}
                  key={subject.activeRevision ?? "draft"}
                  onBlur={(e) => {
                    const features = e.target.value
                      .split("\n")
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (features.join("\n") !== subject.features.join("\n"))
                      commit({
                        ...subject,
                        features,
                        activeRevision: undefined,
                      });
                  }}
                />
                <Numeric
                  label={t.scale}
                  min={0.00001}
                  value={subject.draft.scale}
                  onValue={(scale) => editDraft({ ...subject.draft, scale })}
                />
                <Numeric
                  label={t.heading}
                  value={subject.draft.heading}
                  onValue={(heading) =>
                    editDraft({ ...subject.draft, heading })
                  }
                />
                <label className="model-field">
                  <span>{t.axis}</span>
                  <select
                    value={subject.draft.upAxis}
                    onChange={(e) =>
                      editDraft({
                        ...subject.draft,
                        upAxis: e.target.value as "Y" | "Z",
                      })
                    }
                  >
                    <option>Y</option>
                    <option>Z</option>
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={subject.draft.grounded}
                    onChange={(e) =>
                      editDraft({
                        ...subject.draft,
                        grounded: e.target.checked,
                      })
                    }
                  />
                  {t.ground}
                </label>
              </details>
              <div>
                {subject.revisions.length > 0 && (
                  <select
                    aria-label={t.restore}
                    value={subject.activeRevision ?? ""}
                    onChange={(e) => {
                      const r = subject.revisions.find(
                        (x) => x.id === e.target.value,
                      );
                      if (r) {
                        commit(restoreModelRevision(subject, r));
                        setPoseId("");
                        selectView("");
                      }
                    }}
                  >
                    <option value="">{t.restore}</option>
                    {subject.revisions.map((r) => (
                      <option value={r.id} key={r.id}>
                        {t.revision} {r.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </>
          ) : (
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
        {(!simple || !placeholder) && <div className="model-approval">
          {!shooting && !simple && !subject.activeRevision && (
            !ready ? <p role="status">{t.emptyModel}</p> :
            advanced && !directionsReady ? <p role="status">{t.confirmDirections}</p> :
            pendingReview ? <p role="status">{t.review}</p> :
            startsWithPlaceholder(subject, t.box) ? <p role="status">{t.emptyModel}</p> : null
          )}
          {!shooting &&
            (subject.activeRevision ? (
              <IconButton showLabel
                icon={Camera}
                label={t.openCamera}
                size={16}
                className="model-primary"
                disabled={pendingReview || busy}
                onClick={() => {
                  setMode("shoot");
                  setMark(undefined);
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
                  (advanced && !subject.draft.program && !directionsReady) ||
                  startsWithPlaceholder(subject, t.box) ||
                  !hasDraftGeometry(subject.draft) ||
                  pendingReview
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
