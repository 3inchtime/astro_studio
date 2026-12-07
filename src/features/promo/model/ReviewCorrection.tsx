import { InspectorSummary } from "../InspectorSummary";
import { IconButton } from "../../../components/common/IconButton";
import { Check, Eraser, LoaderCircle, Pencil, ScanEye, WandSparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { applyPartChange, type PartChange } from "./partChange";
import type { InspectionFinding } from "./inspection";
import { proposeReviewCorrection } from "./reviewProposal";
import type { ModelStrings } from "./strings";
import {
  validateParts,
  type ModelDraft,
  type ModelPart,
  type PromoSubject,
  type ReferenceView,
} from "./types";

function before(part: ModelPart, change: PartChange) {
  if(change.field==="floorHeight") return part.dimensions[1]/part.courtyard!.floors;
  if(change.field==="floorCount")return part.courtyard!.floors;
  if(change.field==="outerRadius")return part.dimensions[0]/2;
  if(change.field==="rectangularPlan")return part.dimensions[0]+" × "+part.dimensions[2];
  if (change.field === "finishPreset") return part.color;
  if (change.field === "diameter") return part.tube!.diameter;
  if (change.field === "repeat") return part.repeat;
  return part[change.field][change.axis];
}

interface Proposal {
  draft: ModelDraft;
  change: PartChange;
  reason?: string;
}

export function useReviewCorrection(
  documentId: string,
  subject: PromoSubject,
  part: ModelPart | undefined,
  view: ReferenceView | undefined,
  cameraVersion: number,
  finding?: InspectionFinding,
) {
  const context = useMemo(
    () => ({}),
    [documentId, subject, part, view, cameraVersion, finding],
  );
  const live = useRef<object | undefined>(context);
  const request = useRef(0);
  live.current = context;
  useEffect(() => {
    live.current = context;
    return () => {
      live.current = undefined;
    };
  }, [context]);
  const [state, setState] = useState<{
    context: object;
    busy?: boolean;
    proposal?: Proposal;
    error?: string;
  }>();
  const current = state?.context === context ? state : undefined;

  function preview(change: PartChange, reason?: string) {
    if (live.current !== context || !part || !view) return;
    request.current++;
    try {
      const next = applyPartChange(part, change);
      if (before(part, change) === change.value)
        throw new Error("noReviewChange");
      if (reason) {
        const evidence = { kind: "inferred" as const, viewId: view.id };
        if (change.field === "dimensions") {
          next.axisEvidence = {
            ...part.axisEvidence,
            ["xyz"[change.axis]]: evidence,
          };
          next.parameterEvidence.dimensions =
            part.parameterEvidence.dimensions ?? evidence;
        } else if (change.field !== "finishPreset" && change.field!=="floorCount" && change.field!=="floorHeight" && change.field!=="rectangularPlan" && change.field!=="outerRadius") {
          next.parameterEvidence[change.field] = evidence;
        }
      }
      const draft = {
        ...subject.draft,
        parts: subject.draft.parts.map((p) => (p.id === part.id ? next : p)),
      };
      validateParts(draft.parts, subject.references);
      setState({ context, proposal: { draft, change, reason } });
    } catch (e) {
      setState({ context, error: e instanceof Error ? e.message : String(e) });
    }
  }

  async function suggest(capture: () => string) {
    if (!part || !view || current?.busy) return;
    const token = ++request.current;
    setState({ context, busy: true });
    try {
      const { change, reason } = await proposeReviewCorrection(
        documentId,
        subject.draft,
        part,
        view,
        capture(),
        ...(finding ? [finding] : []),
      );
      if (request.current === token) preview(change, reason);
    } catch (e) {
      if (live.current === context && request.current === token)
        setState({
          context,
          error: e instanceof Error ? e.message : String(e),
        });
    }
  }
  function discard() {
    request.current++;
    setState(undefined);
  }
  return { ...current, preview, suggest, discard };
}

interface Props {
  part: ModelPart;
  view: ReferenceView;
  unit: ModelDraft["unit"];
  review: ReturnType<typeof useReviewCorrection>;
  words: ModelStrings;
  ready: boolean;
  onSuggest: () => void;
  onApply: (draft: ModelDraft) => void;
  finding?: InspectionFinding;
  clearFinding?: { label: string; action: () => void };
}

export function ReviewCorrection({
  part,
  view,
  unit,
  review,
  words: t,
  ready,
  onSuggest,
  onApply,
  finding,
  clearFinding,
}: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (finding) heading.current?.focus();
  }, [finding]);
  const options: Exclude<PartChange, {field: "finishPreset"}>[] = [];
  for (const field of ["dimensions", "position", "rotation", "step"] as const) {
    if (field === "step" && part.repeat === 1) continue;
    for (const axis of [0, 1, 2] as const)
      options.push({ field, axis, value: part[field][axis] });
  }
  options.push({ field: "repeat", value: part.repeat });
  if (part.tube) options.push({ field: "diameter", value: part.tube.diameter });
  const [index, setIndex] = useState(0);
  const selected = options[index] ?? options[0];
  const input = useRef<HTMLInputElement>(null);
  function label(change: PartChange) {
    const field =
      change.field === "dimensions" && part.kind === "tube"
        ? t.centerlineSpan
        : t[change.field];
    return field + ("axis" in change ? " " + "XYZ"[change.axis] : "");
  }
  const proposal = review.proposal,
    change = proposal?.change;
  const suffix = (value: PartChange) =>
    (value.field === "floorCount" || value.field === "repeat" || value.field === "finishPreset")
      ? ""
      : value.field === "rotation"
        ? "°"
        : unit === "mm"
          ? " mm"
          : "";
  return (
    <section className="model-correction" aria-label={t.reviewPart}>
      <div className="model-section-title">
        <h3 ref={heading} tabIndex={-1}>
          {t.reviewPart}
        </h3>
        <span className="model-evidence">
          {part.name} · {t[view.direction]}
        </span>
      </div>
      {finding && (
        <div className="model-correction-result">
          <p>{finding.reason}</p>
          {clearFinding && (
            <IconButton icon={Eraser} label={clearFinding.label} onClick={clearFinding.action} />
          )}
        </div>
      )}
      {proposal && change ? (
        <div className="model-correction-result">
          <div role="status">
            <strong>{t.correctionPreview}</strong>
            <p>
              {label(change)} · {before(part, change)}
              {suffix(change)} → {change.field === "finishPreset" ? t[change.value] : change.value}
              {suffix(change)}
            </p>
            {proposal.reason && <p>{proposal.reason}</p>}
          </div>
          <div className="model-inline">
            <IconButton
              icon={Check}
              label={t.applyCorrection}
              className="model-primary"
              disabled={!ready}
              onClick={() => onApply(proposal.draft)}
            />
            <IconButton icon={X} label={t.cancelCorrection} onClick={review.discard} />
          </div>
        </div>
      ) : (
        view.projection === "orthographic" && (
          <IconButton
            icon={review.busy ? LoaderCircle : WandSparkles}
            label={review.busy ? t.pending : t.suggestCorrection}
            className="model-review-ai"
            aria-busy={!!review.busy}
            disabled={!ready || review.busy}
            onClick={onSuggest}
          />
        )
      )}
      <details className="model-details" hidden={!!proposal}>
        <InspectorSummary icon={Pencil} label={t.manualCorrection} />
        <form
          className="model-correction-manual"
          onSubmit={(event) => {
            event.preventDefault();
            const number = input.current?.valueAsNumber;
            if (number !== undefined && Number.isFinite(number))
              review.preview({ ...selected, value: number });
          }}
        >
          <select
            aria-label={t.manualCorrection}
            value={index}
            onChange={(event) => setIndex(Number(event.target.value))}
          >
            {options.map((option, i) => (
              <option key={label(option)} value={i}>
                {label(option)}
              </option>
            ))}
          </select>
          <label className="model-field">
            <span>
              {t.correctionValue}
              {suffix(selected)}
            </span>
            <input
              ref={input}
              key={label(selected) + selected.value}
              type="number"
              required
              step={selected.field === "repeat" ? 1 : "any"}
              defaultValue={selected.value}
            />
          </label>
          <IconButton icon={ScanEye} label={t.preview} type="submit" disabled={!ready || review.busy} />
        </form>
      </details>
      {review.error && (
        <p role="alert" className="model-alert">
          {t[review.error as keyof ModelStrings] ?? review.error}
        </p>
      )}
    </section>
  );
}
