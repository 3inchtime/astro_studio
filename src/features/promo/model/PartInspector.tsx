import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  applyPartChange,
  interpretPartChange,
  type PartChange,
} from "./partChange";
import {
  createPart,
  type ModelDraft,
  type ModelPart,
  type Shape,
  type Vec3,
} from "./types";
import type { ModelStrings } from "./strings";

export function Numeric({
  label,
  value,
  onValue,
  step = "any",
  min,
  max,
}: {
  label: string;
  value: number;
  onValue: (n: number) => void;
  step?: string;
  min?: number;
  max?: number;
}) {
  const [entry, setEntry] = useState(String(value));
  useEffect(() => {
    setEntry(String(Number(value.toFixed(5))));
  }, [value]);
  function apply() {
    const n = Number(entry);
    if (
      !entry.trim() ||
      !Number.isFinite(n) ||
      (min !== undefined && n < min) ||
      (max !== undefined && n > max)
    ) {
      setEntry(String(value));
      return;
    }
    if (value !== n) onValue(n);
  }
  return (
    <label className="model-field">
      <span>{label}</span>
      <input
        type="number"
        value={entry}
        step={step}
        min={min}
        max={max}
        inputMode="decimal"
        onChange={(e) => setEntry(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
type Props = {
  draft: ModelDraft;
  parts: ModelPart[];
  active: string;
  setActive: (id: string) => void;
  words: ModelStrings;
  onParts: (parts: ModelPart[]) => void;
  onError: (s: string) => void;
  referenceId?: string;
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
  }, [part]);
  const [shape, setShape] = useState<Shape>("box");
  function update(patch: Partial<ModelPart>) {
    onParts(parts.map((p) => (p.id === part.id ? { ...p, ...patch } : p)));
  }
  function numericGroup(key: "dimensions" | "position" | "rotation" | "step") {
    return (
      <fieldset className="model-axes">
        <legend>{t[key]}</legend>
        <div>
          {part[key].map((n, i) => (
            <Numeric
              key={i}
              label={"XYZ"[i]}
              value={n}
              min={key === "dimensions" ? 0.00001 : undefined}
              onValue={(v) => {
                const next = [...part[key]] as Vec3;
                next[i] = v;
                update({
                  [key]: next,
                  parameterEvidence: {
                    ...part.parameterEvidence,
                    [key]: { kind: "user" },
                  },
                  ...(key === "dimensions"
                    ? {
                        axisEvidence: {
                          ...part.axisEvidence,
                          ["xyz"[i]]: { kind: "user" },
                        },
                      }
                    : {}),
                });
              }}
            />
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <div className="model-section">
      <div className="model-section-title">
        <h4>{t.parts}</h4>
        <div className="model-inline">
          <select
            aria-label={t.shape}
            value={shape}
            onChange={(e) => setShape(e.target.value as Shape)}
          >
            {(["box", "cylinder", "extrude", "lathe"] as const).map((k) => (
              <option key={k} value={k}>
                {t[k]}
              </option>
            ))}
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
          <button
            key={p.id}
            aria-pressed={p.id === part?.id}
            onClick={() => setActive(p.id)}
          >
            <i style={{ backgroundColor: p.color }} />
            {p.name}
          </button>
        ))}
      </div>
      {part && (
        <>
          <div className="model-evidence">
            {t.evidence} · {t[part.evidence.kind]}{" "}
            {part.evidence.viewId && (
              <span>{part.evidence.viewId.slice(0, 6)}</span>
            )}
          </div>
          {numericGroup("dimensions")}
          {numericGroup("position")}
          <details className="model-details">
            <summary>{t.editPart}</summary>
            <input
              aria-label={t.editPart}
              value={request}
              onChange={(e) => {
                setRequest(e.target.value);
                setChange(undefined);
              }}
            />
            <button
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
                    applyPartChange(selected, patch);
                    setChange(patch);
                  }
                } catch (e) {
                  if (target.current === selected)
                    onError(e instanceof Error ? e.message : JSON.stringify(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? t.pending : t.preview}
            </button>
            {change && (
              <div className="model-inline">
                <span>
                  {t[change.field]}{" "}
                  {change.field === "repeat" ? "" : "XYZ"[change.axis]} →{" "}
                  {change.value}
                </span>
                <button
                  onClick={() => {
                    try {
                      update(applyPartChange(part, change));
                      setChange(undefined);
                    } catch (e) {
                      onError((e as Error).message);
                    }
                  }}
                >
                  {t.accept}
                </button>
              </div>
            )}
          </details>
          <details className="model-details">
            <summary>{t.details}</summary>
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
            {numericGroup("rotation")}
            <Numeric
              label={t.repeat}
              value={part.repeat}
              step="1"
              min={1}
              max={160}
              onValue={(repeat) =>
                update({
                  repeat,
                  parameterEvidence: {
                    ...part.parameterEvidence,
                    repeat: { kind: "user" },
                  },
                })
              }
            />
            {part.repeat > 1 && numericGroup("step")}
            <label className="model-field">
              <span>{t.material}</span>
              <input
                type="color"
                aria-label={t.material}
                value={part.color}
                onChange={(e) => update({ color: e.target.value })}
              />
            </label>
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
                <button
                  onClick={() =>
                    update({
                      evidence: { kind: "observed", viewId: referenceId },
                    })
                  }
                >
                  {t.checked}
                </button>
              )}
              <button
                onClick={() => {
                  if (parts.some((p) => p.parentId === part.id)) {
                    onError("parentCycle");
                    return;
                  }
                  onParts(parts.filter((p) => p.id !== part.id));
                }}
              >
                <Trash2 size={14} />
                {t.remove}
              </button>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
