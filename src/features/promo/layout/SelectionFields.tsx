import { useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ImagePlus } from "lucide-react";
import { layoutCanvasText } from "../../../lib/canvas/text";
import type { CanvasRect } from "../../../lib/canvas/bounds";
import type { CanvasDocumentContent, CanvasObject } from "../../../types";
import type { PromoCrop, PromoVariant, PromoDocument } from "../types";
import type { LayoutPatch } from "./types";

function Field({
  label,
  value,
  onCommit,
  min,
  max,
  disabled,
}: {
  label: string;
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  return (
    <label className="promo-field">
      {label}
      <input
        type="number"
        disabled={disabled}
        aria-label={label}
        min={min}
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={() => {
          const n = Number(draft);
          if (
            draft.trim() &&
            Number.isFinite(n) &&
            n !== value &&
            (min === undefined || n >= min) &&
            (max === undefined || n <= max)
          )
            onCommit(n);
          else setDraft(String(value));
        }}
      />
    </label>
  );
}

interface SelectionFieldsProps {
  content: CanvasDocumentContent;
  promo: PromoDocument;
  version?: PromoVariant;
  current?: CanvasObject;
  ids: string[];
  bounds: CanvasRect;
  busy: boolean;
  locked: boolean;
  textRef: RefObject<HTMLTextAreaElement | null>;
  choosePhoto: () => void;
  updateCrop: (patch: Partial<PromoCrop>) => void;
  change: (ids: string[], patch: LayoutPatch) => void;
}

export function SelectionFields({
  content,
  promo,
  version,
  current,
  ids,
  bounds,
  busy,
  locked,
  textRef,
  choosePhoto,
  updateCrop,
  change,
}: SelectionFieldsProps) {
  const { t } = useTranslation();
  const msg = (key: string) => t(`promoLayout.${key}`);
  return (
    <>
      {" "}
      {current?.type === "text" && (
        <label className="promo-field">
          {msg("edit")}
          <textarea
            rows={2}
            ref={textRef}
            disabled={locked}
            maxLength={4096}
            value={current.text}
            onChange={(e) => change(ids, { text: e.target.value })}
          />
        </label>
      )}
      {current?.type === "text" &&
        (() => {
          const size = layoutCanvasText(current);
          return size.width > current.width + 1 || size.height > current.height + 1 ? (
            <p className="promo-warning">{msg("overflow")}</p>
          ) : null;
        })()}
      {current &&
        (current.id === version?.slotId ||
          promo.layout.roles[current.id] === "logo" ||
          current.type === "image") && (
          <button
            type="button"
            className="promo-source-button"
            disabled={busy || locked}
            onClick={choosePhoto}
          >
            <ImagePlus size={15} />
            {msg("photo")}
          </button>
        )}
      {version && current?.id === version.slotId && version.source && (
        <fieldset className="promo-crop" disabled={locked}>
          <legend>{msg("crop")}</legend>
          <select
            aria-label={msg("crop")}
            value={version.crop?.fit ?? "cover"}
            onChange={(e) =>
              updateCrop({
                fit: e.target.value as PromoCrop["fit"],
              })
            }
          >
            <option value="cover">{msg("cover")}</option>
            <option value="contain">{msg("contain")}</option>
          </select>
          {version.accepted && <p className="promo-hint">{msg("cropNext")}</p>}
          <div className="promo-grid-fields">
            {(["x", "y"] as const).map((axis) => (
              <Field
                key={axis + "crop" + version.id + version.crop?.[axis]}
                label={msg(axis === "x" ? "anchorX" : "anchorY")}
                value={Math.round((version.crop?.[axis] ?? 0.5) * 100)}
                min={0}
                max={100}
                onCommit={(value) => updateCrop({ [axis]: value / 100 })}
              />
            ))}
          </div>
        </fieldset>
      )}
      <div className="promo-grid-fields">
        <Field
          key={`x-${ids.join()}-${bounds.x}`}
          label="X"
          value={Math.round(bounds.x - content.frame.x)}
          disabled={locked}
          onCommit={(x) => change(ids, { dx: x + content.frame.x - bounds.x })}
        />
        <Field
          key={`y-${ids.join()}-${bounds.y}`}
          label="Y"
          value={Math.round(bounds.y - content.frame.y)}
          disabled={locked}
          onCommit={(y) => change(ids, { dy: y + content.frame.y - bounds.y })}
        />
        {current &&
          "width" in current &&
          (["width", "height"] as const).map((key) => (
            <Field
              key={`${current.id}-${key}-${current[key]}`}
              label={msg(key)}
              value={Math.round(current[key])}
              min={1}
              max={8192}
              disabled={locked}
              onCommit={(v) => change(ids, { [key]: v })}
            />
          ))}
        {current?.type === "text" && (
          <Field
            key={`${current.id}-${current.fontSize}`}
            label={msg("size")}
            value={current.fontSize}
            min={6}
            max={1024}
            disabled={locked}
            onCommit={(v) => change(ids, { fontSize: v })}
          />
        )}
        {current &&
          (current.type === "text" || current.type === "rectangle" || current.type === "ellipse") && (
            <label className="promo-field">
              {msg("color")}
              <input
                type="color"
                disabled={locked}
                value={
                  (current.type === "text" ? current.color : current.fill).match(/^#[0-9a-f]{6}$/i)?.[0] ??
                  "#000000"
                }
                onChange={(e) =>
                  change(ids, {
                    [current.type === "text" ? "color" : "fill"]: e.target.value,
                  })
                }
              />
            </label>
          )}
      </div>
    </>
  );
}
