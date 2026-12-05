import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Camera,
  Download,
  Check,
  Focus,
  ImagePlus,
  Layers3,
  Maximize,
  Plus,
  Ruler,
  ScanLine,
  Upload,
} from "lucide-react";
import {
  calibrate,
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
import { proposeParts } from "./proposal";
import { SceneView, type SceneApi } from "./SceneView";
import PartInspector, { Numeric } from "./PartInspector";
import { modelStrings, type ModelStrings } from "./strings";
import { templateParts } from "./templates";
import {
  confirmDraft,
  createReference,
  createSubject,
  validateParts,
  type Axis,
  type CameraRecipe,
  type CapturedView,
  type Direction,
  type ModelDraft,
  type ModelPart,
  type Primitive,
  type PromoSubject,
  type ReferenceView,
  type Vec2,
} from "./types";
import "./model.css";

interface Props {
  documentId: string;
  subject?: PromoSubject;
  onChange: (subject: PromoSubject) => void;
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
  const [mode, setMode] = useState<"review" | "shoot">("review"),
    [refId, setRefId] = useState(subject.references[0]?.id ?? ""),
    [selected, setSelected] = useState("");
  const [mark, setMark] = useState<Mark>(),
    [points, setPoints] = useState<Vec2[]>([]),
    [length, setLength] = useState(100);
  const [opacity, setOpacity] = useState(0.4),
    [template, setTemplate] = useState<Primitive>("chair"),
    [instruction, setInstruction] = useState("");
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
    [poseId, setPoseId] = useState(""),
    [poseName, setPoseName] = useState("");
  const [fov, setFov] = useState(36),
    [light, setLight] = useState<CameraRecipe["light"]>("studio"),
    [poseKey, resetPose] = useState(0);
  const [dirtyPose, setDirtyPose] = useState(false);
  const [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [readyView, setReadyView] = useState<object>();
  const view = subject.references.find((r) => r.id === refId);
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
  live.current = subject;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    setPartsProposal([]);
    setPendingFit(undefined);
  }, [subject]);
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
    commit({
      ...subject,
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
    setRefId(id);
    setMark(undefined);
    setPoints([]);
    setPendingFit(undefined);
  }
  async function run<T>(work: () => Promise<T>, apply?: (result: T) => void) {
    const snapshot = live.current;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const value = await work();
      if (mounted.current && snapshot === live.current) apply?.(value);
    } catch (e) {
      if (mounted.current)
        setError(
          e instanceof Error
            ? e.message
            : typeof e === "string"
              ? e
              : JSON.stringify(e),
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  function addRefs(firstDirection?: Direction) {
    void run(pickReferenceImages, (items) => {
      if (!items.length) return;
      const refs = items.map(({ image, width: w, height: h }, i) =>
        createReference(
          i === 0 && firstDirection
            ? firstDirection
            : directions[(subject.references.length + i) % directions.length],
          image,
          w,
          h,
        ),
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
    const acceptedIds = new Set(accepted);
    const received = partsProposal.filter((p) => acceptedIds.has(p.id));
    const previous = new Map(subject.draft.parts.map((p) => [p.id, p]));
    for (const p of received) {
      const existing = previous.get(p.id);
      const next = { ...p, parameterEvidence: { ...p.parameterEvidence } };
      if (existing) {
        for (const key of Object.keys(
          existing.parameterEvidence,
        ) as (keyof ModelPart["parameterEvidence"])[]) {
          if (existing.parameterEvidence[key]?.kind === "user") {
            Object.assign(next, { [key]: existing[key] });
            next.parameterEvidence[key] = existing.parameterEvidence[key];
          }
        }
      }
      previous.set(p.id, next);
    }
    editDraft({
      ...subject.draft,
      source: undefined,
      parts: [...previous.values()],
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
  const draft = shooting && revision ? revision.draft : subject.draft;
  const review = shooting ? undefined : view;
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
  function viewLabel(id?: string) {
    const index = subject.references.findIndex((v) => v.id === id);
    if (index < 0) return t.measured;
    const ref = subject.references[index];
    return [String(index + 1), t[ref.direction], ref.level]
      .filter(Boolean)
      .join(" · ");
  }
  function previewHull(samples: HullSample[], sources: AxisSources = {}) {
    const { part, unit, conflicts, viewScales } = makeHull(
      samples,
      t.hull,
      sources,
    );
    const draft = { ...createSubject().draft, parts: [part], unit };
    setPendingFit({
      draft,
      viewScales,
      hull: { samples, sources, conflicts },
      message:
        t.hullPreview +
        " · " +
        part.dimensions.map((d) => Number(d.toFixed(2))).join(" × ") +
        " " +
        (unit === "mm" ? "mm" : t.relative),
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
  const quality = subject.draft.unit === "mm" ? "mm" : t.relative;
  return (
    <section className="model-studio">
      <div className="model-stage-column">
        <div className="model-stage-toolbar">
          <div className="model-switch" role="group" aria-label={t.model}>
            <button
              aria-pressed={!shooting}
              onClick={() => {
                setMode("review");
                setMark(undefined);
              }}
            >
              <ScanLine size={15} />
              {t.review}
            </button>
            <button
              aria-pressed={shooting}
              onClick={() => {
                setMode("shoot");
                setMark(undefined);
              }}
            >
              <Camera size={15} />
              {t.shoot}
            </button>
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
          draft={draft}
          width={width}
          height={height}
          review={review}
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
                : view
                  ? t[view.direction]
                  : t.none}
          </span>
          <span>
            {shooting
              ? width + " × " + height
              : view
                ? orientedSize(view).join(" × ")
                : quality}
          </span>
        </div>
        {!shooting && view && (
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
        {!shooting ? (
          <>
            <div className="model-section">
              <div className="model-section-title">
                <h4>{t.references}</h4>
                <button disabled={busy} onClick={() => addRefs()}>
                  <ImagePlus size={15} />
                  {t.add}
                </button>
              </div>
              <select
                aria-label={t.references}
                value={view?.id ?? ""}
                onChange={(e) => selectView(e.target.value)}
              >
                <option value="">{t.none}</option>
                {subject.references.map((v, i) => (
                  <option key={v.id} value={v.id}>
                    {i + 1} · {t[v.direction]}
                    {v.level ? " · " + v.level : ""}
                  </option>
                ))}
              </select>
              {supplement && (
                <div className="model-supplement">
                  <small>{t.missingSide}</small>
                  <button disabled={busy} onClick={() => addRefs(supplement)}>
                    <ImagePlus size={14} />
                    {t.supplement} · {t[supplement]}
                  </button>
                </div>
              )}
              {view && (
                <>
                  <div className="model-inline">
                    <select
                      aria-label={t.reference}
                      value={view.direction}
                      onChange={(e) =>
                        updateView({
                          ...view,
                          direction: e.target.value as Direction,
                        })
                      }
                    >
                      {directions.map((d) => (
                        <option key={d} value={d}>
                          {t[d]}
                        </option>
                      ))}
                    </select>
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
                    <button
                      onClick={() =>
                        updateView(
                          reviseTransform(view, {
                            quarterTurns: (view.quarterTurns + 1) % 4,
                          }),
                        )
                      }
                    >
                      {t.rotate}
                    </button>
                    <button
                      aria-pressed={view.mirrored}
                      onClick={() =>
                        updateView(
                          reviseTransform(view, { mirrored: !view.mirrored }),
                        )
                      }
                    >
                      {t.mirror}
                    </button>
                    <button
                      aria-pressed={mark === "crop"}
                      onClick={() => beginMark("crop")}
                    >
                      {t.crop}
                    </button>
                    {view.sourceSize && (
                      <button
                        onClick={() => {
                          const next = createReference(
                            directions[
                              subject.references.length % directions.length
                            ],
                            view.image,
                            ...view.sourceSize!,
                          );
                          commit({
                            ...subject,
                            activeRevision: undefined,
                            references: [...subject.references, next],
                          });
                          selectView(next.id);
                          beginMark("crop");
                        }}
                      >
                        {t.sheetView}
                      </button>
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
                        <button
                          aria-pressed={mark === "ruler"}
                          onClick={() => {
                            setLength(view.ruler?.length ?? length);
                            beginMark("ruler");
                          }}
                        >
                          <Ruler size={14} />
                          {t.calibrate}
                        </button>
                        <button
                          aria-pressed={mark === "origin"}
                          onClick={() => beginMark("origin")}
                        >
                          {t.origin}
                        </button>
                        {part && !subject.draft.source && (
                          <button
                            aria-pressed={mark === "fitPart"}
                            onClick={() => beginMark("fitPart")}
                          >
                            {t.fitPart}
                          </button>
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
                <h4>{t.choose}</h4>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(pickGlb, (source) => {
                      if (source) {
                        editDraft(draftFromGlb(source));
                        selectView("");
                      }
                    })
                  }
                >
                  <Upload size={14} />
                  {t.importGlb}
                </button>
              </div>
              <div className="model-inline">
                <select
                  aria-label={t.choose}
                  value={template}
                  onChange={(e) => setTemplate(e.target.value as Primitive)}
                >
                  {(["chair", "building", "bottle", "block"] as const).map(
                    (k) => (
                      <option key={k} value={k}>
                        {t[k]}
                      </option>
                    ),
                  )}
                </select>
                <button
                  onClick={() => {
                    const parts = templateParts(template, t);
                    editDraft({ ...createSubject().draft, parts });
                    setSelected(parts[0].id);
                  }}
                >
                  <Box size={14} />
                  {t.accept}
                </button>
              </div>
              {subject.references.length > 0 && (
                <button disabled={busy} onClick={localHull}>
                  <ScanLine size={14} />
                  {t.hull}
                </button>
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
                        previewHull(hull.samples, {
                          ...hull.sources,
                          [axis]: id,
                        })
                      }
                    />
                  ))}
                  <button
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
                                modelUnitsPerPixel: pendingFit.viewScales[v.id],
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
                    }}
                  >
                    <Check size={14} />
                    {t.accept}
                  </button>
                </div>
              )}
              {subject.draft.source && (
                <p className="model-source">{subject.draft.source.name}</p>
              )}
            </div>
            {!subject.draft.source && (
              <PartInspector
                draft={subject.draft}
                parts={subject.draft.parts}
                active={selected}
                setActive={setSelected}
                words={t}
                referenceId={view?.id}
                onParts={(parts) => editDraft({ ...subject.draft, parts })}
                onError={onError}
              />
            )}
            <details className="model-section model-details">
              <summary>{t.instructions}</summary>
              <textarea
                rows={2}
                aria-label={t.instructions}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
              />
              <button
                disabled={busy || !subject.references.length}
                onClick={() =>
                  void run(
                    () =>
                      proposeParts(
                        subject,
                        documentId,
                        instruction || t.drawing,
                      ),
                    (list) => {
                      setPartsProposal(list);
                      setAccepted(list.map((p) => p.id));
                    },
                  )
                }
              >
                {busy ? t.pending : t.propose}
              </button>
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
                  <button onClick={acceptProposal} disabled={!accepted.length}>
                    {t.accept}
                  </button>
                </>
              )}
            </details>
            <details className="model-section model-details">
              <summary>{t.features}</summary>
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
                    commit({ ...subject, features, activeRevision: undefined });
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
                onValue={(heading) => editDraft({ ...subject.draft, heading })}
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
                    editDraft({ ...subject.draft, grounded: e.target.checked })
                  }
                />
                {t.ground}
              </label>
            </details>
            <div className="model-section model-approval">
              <button
                className="model-primary"
                disabled={!ready || busy}
                onClick={() => {
                  try {
                    commit(confirmDraft(subject));
                    setPoseId("");
                    setMode("shoot");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <Check size={16} />
                {t.confirm}
              </button>
              {subject.revisions.length > 0 && (
                <select
                  aria-label={t.restore}
                  value={subject.activeRevision ?? ""}
                  onChange={(e) => {
                    const r = subject.revisions.find(
                      (x) => x.id === e.target.value,
                    );
                    if (r) {
                      commit({
                        ...subject,
                        draft: structuredClone(r.draft),
                        features: [...r.features],
                        references: structuredClone(r.references),
                        activeRevision: r.id,
                      });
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
                <h4>{t.pose}</h4>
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
              {revision && missingOrthographicView(revision.references) && (
                <small>{t.missingSide}</small>
              )}
              {revision ? (
                <p className="model-source">
                  <Layers3 size={14} />
                  {t.revision} {revision.name} ·{" "}
                  {revision.draft.source?.name ??
                    revision.draft.parts.length + " " + t.parts}
                </p>
              ) : (
                <p>{t.needRevision}</p>
              )}
              {revision && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(
                      async () => {
                        const { exportReviewedModel } = await import(
                          "./exportModel"
                        );
                        return exportReviewedModel(revision);
                      },
                      (saved) => {
                        if (saved) setStatus(t.modelExported);
                      },
                    )
                  }
                >
                  <Download size={14} />
                  {t.exportGlb}
                </button>
              )}
              <button
                disabled={!ready || !revision || busy}
                onClick={saveCamera}
              >
                <Plus size={14} />
                {t.save}
              </button>
              {saved &&
                subject.activeRevision &&
                (saved.modelRevision !== subject.activeRevision ||
                  saved.width !== width ||
                  saved.height !== height) && (
                  <button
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
                  >
                    {t.reuse}
                  </button>
                )}
              {saved && dirtyPose && <small>{t.moved}</small>}
              {saved && (
                <button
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
                >
                  <Camera size={15} />
                  {t.use}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
