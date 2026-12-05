import { IconButton } from "../../../components/common/IconButton";
import { Check, History, LoaderCircle, Ruler, ScanEye, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  measureArmrestBand,
  measureArmrestWidth,
  fitArmrestWidth,
} from "./armrestWidth";
import { proposeArmrestWidth } from "./armrestProposal";
import { calibrate, orientedSize } from "./calibration";
import { referenceCanvas } from "./ReferenceImage";
import { silhouetteMask, type Mask } from "./silhouette";
import type { BandGuide } from "./ArmrestBand";
import type { ModelStrings } from "./strings";
import {
  validateParts,
  type ModelDraft,
  type ModelPart,
  type ReferenceView,
} from "./types";

export interface ArmrestFrame {
  guide: BandGuide;
  draft?: ModelDraft;
  busy: boolean;
}

interface Props {
  documentId: string;
  scope: object;
  draft: ModelDraft;
  view: ReferenceView;
  selected: ModelPart;
  ready: boolean;
  words: ModelStrings;
  capture: () => string;
  onFrame: (frame: ArmrestFrame) => void;
  apply: (draft: ModelDraft) => void;
}
const errorKey = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ArmrestWidthReview({
  documentId,
  scope,
  draft,
  view,
  selected,
  ready,
  words: t,
  capture,
  onFrame,
  apply,
}: Props) {
  const tubes = draft.parts.filter((p) => p.kind === "tube");
  const [, height] = orientedSize(view);
  const record = draft.armrestReview;
  const restored =
    record?.viewId === view.id &&
    record.partIds.every((id) => tubes.some((p) => p.id === id)) &&
    (selected.kind !== "tube" || record.partIds.includes(selected.id))
      ? record
      : undefined;
  const [first, setFirst] = useState(
    restored?.partIds[0] ??
      (selected.kind === "tube" ? selected.id : (tubes[0]?.id ?? "")),
  );
  const [second, setSecond] = useState(restored?.partIds[1] ?? "");
  const [band, setBand] = useState<[number, number]>(() =>
    restored && restored.band[1] <= height
      ? [...restored.band]
      : [Math.floor(height * 0.39), Math.ceil(height * 0.45)],
  );
  const [official, setOfficial] = useState(
    restored?.targetSource === "manufacturer"
      ? String(restored.targetWidthMm)
      : "",
  );
  const [targetSource, setTargetSource] = useState<"drawing" | "manufacturer">(
    restored?.targetSource ?? "drawing",
  );
  const calibrated = draft.unit === "mm" && !!calibrate(view);
  const [image, setImage] = useState<{
    view: ReferenceView;
    mask?: Mask;
    error?: string;
  }>();
  useEffect(() => {
    if (!calibrated) return;
    let active = true;
    referenceCanvas(view, 1024)
      .then((canvas) => {
        if (!active) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("missingReference");
        const mask = silhouetteMask(
          ctx.getImageData(0, 0, canvas.width, canvas.height),
        );
        setImage({ view, mask });
      })
      .catch((e) => {
        if (active) setImage({ view, error: errorKey(e) });
      });
    return () => {
      active = false;
    };
  }, [view, calibrated]);

  const mask = image?.view === view ? image.mask : undefined;
  const ids = useMemo(
    () => (second ? [first, second] : [first]),
    [first, second],
  );
  const measurement = useMemo(() => {
    if (!calibrated) return { error: "scaleFirst" };
    if (band[0] >= band[1]) return { error: "invalidSize" };
    if (!mask) return { error: image?.view === view ? image.error : undefined };
    try {
      const drawing = measureArmrestBand(view, mask, band);
      return { drawing, before: measureArmrestWidth(draft, ids) };
    } catch (e) {
      return { error: errorKey(e) };
    }
  }, [calibrated, view, image, mask, band, draft, ids]);
  const officialMm = official.trim() ? Number(official) : undefined;
  const validOfficial =
    officialMm !== undefined &&
    Number.isFinite(officialMm) &&
    officialMm > 0 &&
    officialMm <= 1e7;
  const saved =
    record?.viewId === view.id &&
    record.partIds.length === ids.length &&
    ids.every((id) => record.partIds.includes(id))
      ? record
      : undefined;
  const target =
    targetSource === "drawing"
      ? measurement.drawing?.sourceWidthMm
      : validOfficial
        ? officialMm
        : undefined;
  const session = useMemo(
    () => ({}),
    [scope, ids, band, official, targetSource, view, draft],
  );
  const live = useRef<object | undefined>(session);
  live.current = session;
  useLayoutEffect(() => {
    live.current = session;
    return () => {
      live.current = undefined;
    };
  }, [session]);
  const [action, setAction] = useState<{
    session: object;
    busy?: boolean;
    error?: string;
    candidate?: ReturnType<typeof fitArmrestWidth>;
    reason?: string;
  }>();
  const current = action?.session === session ? action : undefined;
  const candidate = current?.candidate;
  useLayoutEffect(() => {
    const drawing = measurement.drawing;
    onFrame({
      guide: {
        band,
        setBand,
        edges: drawing ? [drawing.leftPx, drawing.rightPx] : undefined,
      },
      draft: candidate?.draft,
      busy: !!current?.busy,
    });
  }, [onFrame, band, measurement.drawing, candidate, current?.busy]);

  async function preview(ai: boolean) {
    if (
      !ready ||
      !measurement.drawing ||
      measurement.before === undefined ||
      target === undefined ||
      current?.busy
    )
      return;
    try {
      setAction({ session, busy: true });
      let desired = target,
        reason: string | undefined;
      if (ai) {
        const suggestion = await proposeArmrestWidth(
          documentId,
          draft,
          view,
          capture(),
          {
            partIds: ids,
            band,
            sourceWidthMm: measurement.drawing.sourceWidthMm,
            modelWidthMm: measurement.before,
            officialWidthMm: validOfficial ? officialMm : undefined,
            targetSource,
          },
        );
        if (live.current !== session) return;
        desired = suggestion.widthMm;
        reason = suggestion.reason;
      }
      const fit = fitArmrestWidth(draft, ids, target, desired);
      validateParts(fit.draft.parts);
      setAction({ session, candidate: fit, reason });
    } catch (e) {
      if (live.current === session) setAction({ session, error: errorKey(e) });
    }
  }
  const fmt = (v: number) =>
    Number(v.toFixed(3)).toLocaleString(undefined, {
      maximumFractionDigits: 3,
    }) + " mm";
  const disabled =
    !ready ||
    !measurement.drawing ||
    measurement.before === undefined ||
    target === undefined ||
    current?.busy;
  function numberField(
    label: string,
    value: number,
    onChange: (v: number) => void,
  ) {
    return (
      <label className="model-field">
        <span>{label}</span>
        <input
          type="number"
          min={0}
          max={height}
          step="1"
          value={Number.isFinite(value) ? value : ""}
          onChange={(e) => onChange(e.target.valueAsNumber)}
        />
      </label>
    );
  }
  const error = current?.error ?? measurement.error;
  return (
    <section className="model-arm-width" aria-label={t.armrestWidth}>
      <div className="model-width-pickers">
        <label className="model-field">
          <span>{t.firstTube}</span>
          <select
            value={first}
            onChange={(e) => {
              setFirst(e.target.value);
              if (second === e.target.value) setSecond("");
            }}
          >
            {tubes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="model-field">
          <span>{t.secondTube}</span>
          <select value={second} onChange={(e) => setSecond(e.target.value)}>
            <option value="">{t.singleRail}</option>
            {tubes
              .filter((p) => p.id !== first)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <p className="model-evidence">{t.armBandHint}</p>
      <div className="model-width-pickers">
        {numberField(t.bandTop, band[0], (v) => setBand([v, band[1]]))}
        {numberField(t.bandBottom, band[1], (v) => setBand([band[0], v]))}
      </div>
      <div className="model-width-pickers">
        <label className="model-field">
          <span>{t.officialWidth}</span>
          <input
            type="number"
            step="any"
            min="0.001"
            value={official}
            onChange={(e) => setOfficial(e.target.value)}
          />
        </label>
        <label className="model-field">
          <span>{t.widthTarget}</span>
          <select
            value={targetSource}
            onChange={(e) =>
              setTargetSource(e.target.value as typeof targetSource)
            }
          >
            <option value="drawing">{t.drawingWidth}</option>
            <option value="manufacturer" disabled={!validOfficial}>
              {t.officialWidth}
            </option>
          </select>
        </label>
      </div>
      {measurement.drawing && (
        <p className="model-width-evidence">
          {t.drawingWidth}{" "}
          <strong>{fmt(measurement.drawing.sourceWidthMm)}</strong>
          {validOfficial && (
            <>
              {" "}
              · {t.officialWidth} <strong>{fmt(officialMm!)}</strong>
            </>
          )}
        </p>
      )}
      {measurement.before !== undefined && target !== undefined && (
        <table className="model-width-results" aria-label={t.armrestWidth}>
          <thead>
            <tr>
              <th scope="col">{t.armrestWidth}</th>
              <th scope="col">{t.model}</th>
              <th scope="col">{t.absoluteError}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{t.currentWidth}</th>
              <td>{fmt(measurement.before)}</td>
              <td>{fmt(Math.abs(measurement.before - target))}</td>
            </tr>
            {candidate && (
              <tr>
                <th scope="row">{t.correctionPreview}</th>
                <td>{fmt(candidate.afterMm)}</td>
                <td>{fmt(Math.abs(candidate.afterMm - target))}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      {saved && (
        <details className="model-details">
          <summary aria-label={t.savedWidthReview} title={t.savedWidthReview} className="promo-disclosure"><History size={16} aria-hidden="true" /></summary>
          <p>
            {t.widthTarget} ·{" "}
            {saved.targetSource === "manufacturer"
              ? t.officialWidth
              : t.drawingWidth}{" "}
            · {fmt(saved.targetWidthMm)}
          </p>
          <p>
            {t.armrestWidth} · {fmt(saved.beforeMm)} → {fmt(saved.afterMm)}
          </p>
          <p>
            {t.absoluteError} ·{" "}
            {fmt(Math.abs(saved.targetWidthMm - saved.beforeMm))} →{" "}
            {fmt(Math.abs(saved.targetWidthMm - saved.afterMm))}
          </p>
        </details>
      )}
      {current?.reason && <p>{current.reason}</p>}
      {error && (
        <p className="model-alert" role="alert">
          {t[error as keyof ModelStrings] ?? error}
        </p>
      )}
      {calibrated && !image && <p role="status">{t.pending}</p>}
      <div className="model-inline">
        {candidate ? (
          <>
            <IconButton
              icon={Check}
              label={t.applyCorrection}
              className="model-primary"
              disabled={!ready}
              onClick={() => {
                if (
                  live.current === session &&
                  measurement.drawing &&
                  target !== undefined
                )
                  apply({
                    ...candidate.draft,
                    armrestReview: {
                      viewId: view.id,
                      partIds: [...ids],
                      band: [...band],
                      targetSource,
                      sourceWidthMm: measurement.drawing.sourceWidthMm,
                      targetWidthMm: target,
                      beforeMm: candidate.beforeMm,
                      afterMm: candidate.afterMm,
                      method: current?.reason ? "ai" : "measured",
                    },
                  });
              }}
            />
            <IconButton icon={X} label={t.cancelCorrection} onClick={() => setAction(undefined)} />
          </>
        ) : (
          <>
            <IconButton icon={ScanEye} label={t.previewWidth} disabled={disabled} onClick={() => void preview(false)} />
            <IconButton
              icon={current?.busy ? LoaderCircle : Ruler}
              label={current?.busy ? t.pending : t.askWidth}
              aria-busy={!!current?.busy}
              disabled={disabled}
              onClick={() => void preview(true)}
            />
          </>
        )}
      </div>
    </section>
  );
}
