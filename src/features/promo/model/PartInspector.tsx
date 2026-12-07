import { InspectorSummary } from "../InspectorSummary";
import { IconButton } from "../../../components/common/IconButton";
import { useEffect, useRef, useState } from "react";
import { Check, ListChecks, ListTree, LoaderCircle, Pencil, Plus, ScanEye, Trash2 } from "lucide-react";
import {
  applyPartChange,
  interpretPartChange,
  type PartChange,
} from "./partChange";
import {
  DEFAULT_PART_FINISH,
  createPart,
  validateTube,
  type ModelDraft,
  type ModelPart,
  type Shape,
  type Vec3,
} from "./types";
import { validateHoles, type ProfileHole } from "./perforations";
import type { ModelStrings } from "./strings";
import { Numeric } from "./Numeric";
import { LoftInspector } from "./LoftInspector";
import {applySurfaceFinish, finishes} from "./surfaceFinish";
export { Numeric };

type Props = {
  draft: ModelDraft;
  parts: ModelPart[];
  active: string;
  setActive: (id: string) => void;
  words: ModelStrings;
  onParts: (parts: ModelPart[]) => void;
  onError: (s: string) => void;
  referenceId?: string;
  hideTextReview?: boolean;
  onPreviewChange?: (change: PartChange) => void;
};
export default function PartInspector({
  draft,
  parts,
  active,
  setActive,
  words: t,
  onParts,
  onError,
  referenceId,
  onPreviewChange,
  hideTextReview,
}: Props) {
  const part = parts.find((p) => p.id === active) ?? parts[0];
  const [request, setRequest] = useState(""),
    [change, setChange] = useState<PartChange>(),
    [busy, setBusy] = useState(false);
  const target = useRef<ModelPart | undefined>(part);
  useEffect(() => {
    target.current = part;
    setChange(undefined);
    setRequest("");
    return () => {
      target.current = undefined;
    };
  }, [part, referenceId, draft]);
  const [shape, setShape] = useState<Shape>("box");
  function update(patch: Partial<ModelPart>) {
    onParts(parts.map((p) => (p.id === part.id ? { ...p, ...patch } : p)));
  }
  function applyNumeric(change: PartChange) {
    try {
      update(applyPartChange(part, change));
    } catch (e) {
      onError((e as Error).message);
    }
  }
  function numericGroup(key: "dimensions" | "position" | "rotation" | "step") {
    return (
      <fieldset className="model-axes">
        <legend>
          {key === "dimensions" && part.kind === "tube"
            ? t.centerlineSpan
            : t[key]}
        </legend>
        <div>
          {part[key].map((n, i) => (
            <Numeric
              key={i}
              label={"XYZ"[i]}
              value={n}
              min={key === "dimensions" ? 0.00001 : undefined}
              onValue={(value) =>
                applyNumeric({ field: key, axis: i as 0 | 1 | 2, value })
              }
            />
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <div className="model-section">
      <div className="model-section-title">
        <h3>{t.parts}</h3>
        <div className="model-inline">
          <select
            aria-label={t.shape}
            value={shape}
            onChange={(e) => setShape(e.target.value as Shape)}
          >
            {(["box", "cylinder", "extrude", "lathe", "tube", "loft"] as const).map(
              (k) => (
                <option key={k} value={k}>
                  {t[k]}
                </option>
              ),
            )}
          </select>
          <button
            title={t.add}
            aria-label={t.add + " " + t.parts}
            onClick={() => {
              const p = createPart(shape, t[shape] + " " + (parts.length + 1));
              onParts([...parts, p]);
              setActive(p.id);
            }}
          >
            <Plus size={15} />
          </button>
        </div>
      </div>
      <div className="model-parts" role="group" aria-label={t.parts}>
        {parts.map((p) => (
          <label key={p.id} className="model-part-item">
            <button
              type="button"
              aria-label={p.name}
              title={p.name}
              aria-pressed={p.id === part?.id}
              onClick={() => setActive(p.id)}
            >
              <i style={{ backgroundColor: p.color }} aria-hidden="true" />
            </button>
            <span>{p.name}</span>
          </label>
        ))}
      </div>
      {part && (
        <>
          <div className="model-evidence">
            {t.evidence} · {part.evidence.source === "ai" ? `AI · ${t[part.evidence.kind]}` : t[part.evidence.kind]}{" "}
            {part.evidence.viewId && (
              <span>{part.evidence.viewId.slice(0, 6)}</span>
            )}
          </div>
          {numericGroup("dimensions")}
          {part.courtyard && <div className="model-finish-fields">
            <Numeric label={t.floorCount} value={part.courtyard.floors} min={1} max={24} step="1" onValue={value=>applyNumeric({field:"floorCount",value})}/>
            <Numeric label={t.floorHeight} value={part.dimensions[1]/part.courtyard.floors} min={0.001} onValue={value=>applyNumeric({field:"floorHeight",value})}/>
            {part.courtyard.plan==="circle" && <Numeric label={t.outerRadius} value={part.dimensions[0]/2} onValue={value=>applyNumeric({field:"outerRadius",value})}/>}
          </div>}
          {part.kind === "tube" && part.tube && (
            <Numeric
              label={t.diameter + (draft.unit === "mm" ? " (mm)" : "")}
              value={part.tube.diameter}
              min={0.00001}
              max={1e7}
              onValue={(value) => applyNumeric({ field: "diameter", value })}
            />
          )}
          <details className="model-details" hidden={hideTextReview}>
            <InspectorSummary icon={Pencil} label={t.editPart} />
            <input
              aria-label={t.editPart}
              value={request}
              onChange={(e) => {
                setRequest(e.target.value);
                setChange(undefined);
              }}
            />
            <IconButton
              icon={busy ? LoaderCircle : ScanEye}
              label={busy ? t.pending : t.preview}
              disabled={busy || !request.trim()}
              onClick={async () => {
                const selected = part;
                setBusy(true);
                try {
                  const patch = await interpretPartChange(
                    request,
                    selected,
                    draft,
                  );
                  if (target.current === selected) {
                    if (onPreviewChange) onPreviewChange(patch);
                    else {
                      applyPartChange(selected, patch);
                      setChange(patch);
                    }
                  }
                } catch (e) {
                  if (target.current === selected)
                    onError(e instanceof Error ? e.message : JSON.stringify(e));
                } finally {
                  setBusy(false);
                }
              }}
            />
            {change && (
              <div className="model-inline">
                <span>
                  {t[change.field]} {"axis" in change ? "XYZ"[change.axis] : ""}{" "}
                  → {change.field === "finishPreset" ? t[change.value] : change.value}
                </span>
                <IconButton
                  icon={Check}
                  label={t.accept}
                  onClick={() => {
                    try {
                      update(applyPartChange(part, change));
                      setChange(undefined);
                    } catch (e) {
                      onError((e as Error).message);
                    }
                  }}
                />
              </div>
            )}
          </details>
          <details className="model-details">
            <InspectorSummary icon={ListTree} label={t.details} />
            <label className="model-field">
              <span>{t.name}</span>
              <input
                defaultValue={part.name}
                key={part.id + part.name}
                onBlur={(e) => {
                  if (e.target.value.trim())
                    update({ name: e.target.value.trim() });
                }}
              />
            </label>
            {numericGroup("position")}
            {numericGroup("rotation")}
            <Numeric
              label={t.repeat}
              value={part.repeat}
              step="1"
              min={1}
              max={160}
              onValue={(value) => applyNumeric({ field: "repeat", value })}
            />
            {part.repeat > 1 && numericGroup("step")}
            <label className="model-field">
              <span>{t.material}</span>
              <input
                type="color"
                aria-label={t.material}
                value={part.color}
                onChange={(e) =>
                  update({
                    color: e.target.value,
                    parameterEvidence: {
                      ...part.parameterEvidence,
                      color: { kind: "user" },
                    },
                  })
                }
              />
            </label>
            <label className="model-field"><span>{t.finishPreset}</span>
              <select value="" onChange={e => { const key=e.target.value as keyof typeof finishes; if (key in finishes) update(applySurfaceFinish(part,key)); }}>
                <option value="">{t.choose}</option>
                {(Object.keys(finishes) as (keyof typeof finishes)[]).map(k=><option key={k} value={k}>{t[k]}</option>)}
              </select>
            </label>
            <div className="model-finish-fields">
              {(["roughness", "metalness"] as const).map((field) => (
                <Numeric
                  key={field}
                  label={t[field]}
                  value={part[field] ?? DEFAULT_PART_FINISH[field]}
                  min={0}
                  max={1}
                  step="0.01"
                  onValue={(value) =>
                    update({
                      [field]: value,
                      parameterEvidence: {
                        ...part.parameterEvidence,
                        [field]: { kind: "user" },
                      },
                    })
                  }
                />
              ))}
            </div>
            <label className="model-field">
              <span>{t.parent}</span>
              <select
                value={part.parentId ?? ""}
                onChange={(e) =>
                  update({ parentId: e.target.value || undefined })
                }
              >
                <option value="">{t.root}</option>
                {parts
                  .filter((p) => p.id !== part.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            {part.kind === "loft" && part.loft && (
              <LoftInspector
                key={part.id}
                loft={part.loft}
                words={t}
                onError={onError}
                onChange={(loft) => update({
                  loft,
                  parameterEvidence: { ...part.parameterEvidence, loft: { kind: "user" } },
                })}
              />
            )}
            {part.kind === "tube" && part.tube && (
              <label className="model-field">
                <span>{t.tubePath}</span>
                <textarea
                  key={part.id + JSON.stringify(part.tube.path)}
                  rows={4}
                  defaultValue={part.tube.path
                    .map((p) => p.join(","))
                    .join("\n")}
                  onBlur={(e) => {
                    const path = e.currentTarget.value
                      .trim()
                      .split(/[\n;]/)
                      .map((line) =>
                        line
                          .trim()
                          .split(/\s*,\s*|\s+/)
                          .map((token) => (token ? Number(token) : NaN)),
                      ) as Vec3[];
                    if (
                      JSON.stringify(path) === JSON.stringify(part.tube!.path)
                    )
                      return;
                    const tube = { ...part.tube!, path };
                    try {
                      validateTube(tube, part.dimensions);
                      update({
                        tube,
                        parameterEvidence: {
                          ...part.parameterEvidence,
                          tubePath: { kind: "user" },
                        },
                      });
                    } catch (error) {
                      onError((error as Error).message);
                    }
                  }}
                />
              </label>
            )}
            {part.kind === "extrude" && (
              <label className="model-field">
                <span>{t.profileHoles}</span>
                <textarea
                  key={part.id + JSON.stringify(part.holes)}
                  rows={3}
                  defaultValue={
                    part.holes?.map((h) => h.join(", ")).join("\n") ?? ""
                  }
                  onBlur={(event) => {
                    const text = event.currentTarget.value.trim();
                    const holes = text
                      ? text.split(/[\n;]/).map(
                          (line) =>
                            line
                              .trim()
                              .split(/\s*,\s*|\s+/)
                              .map((v) => (v ? Number(v) : NaN)) as ProfileHole,
                        )
                      : [];
                    if (
                      JSON.stringify(holes) === JSON.stringify(part.holes ?? [])
                    )
                      return;
                    try {
                      validateHoles(holes, part.profile);
                      update({
                        holes,
                        parameterEvidence: {
                          ...part.parameterEvidence,
                          holes: { kind: "user" },
                        },
                      });
                    } catch {
                      onError("invalidPart");
                    }
                  }}
                />
              </label>
            )}
            {(part.kind === "extrude" || part.kind === "lathe") && (
              <label className="model-field">
                <span>{t.profile}</span>
                <textarea
                  key={part.id + JSON.stringify(part.profile)}
                  rows={4}
                  defaultValue={part.profile.map((p) => p.join(",")).join("\n")}
                  onBlur={(e) => {
                    const profile = e.target.value
                      .trim()
                      .split(/\n|;/)
                      .map((line) => line.trim().split(/[, ]+/).map(Number));
                    if (
                      profile.some(
                        (v) => v.length !== 2 || !v.every(Number.isFinite),
                      )
                    ) {
                      onError("invalidPart");
                      return;
                    }
                    update({
                      profile: profile as [number, number][],
                      parameterEvidence: {
                        ...part.parameterEvidence,
                        profile: { kind: "user" },
                      },
                    });
                  }}
                />
              </label>
            )}
            <div className="model-inline">
              {referenceId && (
                <IconButton
                  icon={ListChecks}
                  label={t.checked}
                  onClick={() =>
                    update({
                      evidence: { kind: "observed", viewId: referenceId },
                    })
                  }
                />
              )}
              <IconButton
                icon={Trash2}
                label={t.remove}
                size={14}
                onClick={() => {
                  if (parts.some((p) => p.parentId === part.id)) {
                    onError("parentCycle");
                    return;
                  }
                  onParts(parts.filter((p) => p.id !== part.id));
                }}
              />
            </div>
          </details>
        </>
      )}
    </div>
  );
}
