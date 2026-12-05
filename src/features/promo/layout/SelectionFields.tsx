import { IconButton } from "../../../components/common/IconButton";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { useTranslation } from "react-i18next";
import { Bold, ImagePlus, Italic, Type } from "lucide-react";
import { CANVAS_FONTS, normalizeTextStyle, layoutCanvasText } from "../../../lib/canvas/text";
import type { CanvasRect } from "../../../lib/canvas/bounds";
import type { CanvasDocumentContent, CanvasObject } from "../../../types";
import type { PromoCrop, PromoVariant, PromoDocument } from "../types";
import type { LayoutPatch } from "./types";

type InvalidFieldCount = Dispatch<SetStateAction<number>>;
const InvalidFieldsContext = createContext<InvalidFieldCount | null>(null);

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
  min: number;
  max: number;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(String(value));
  const [invalid, setInvalid] = useState(false);
  const feedbackId = useId();
  const setInvalidFields = useContext(InvalidFieldsContext);
  useEffect(() => {
    if (!invalid || !setInvalidFields) return;
    setInvalidFields((count) => count + 1);
    return () => setInvalidFields((count) => count - 1);
  }, [invalid, setInvalidFields]);
  return (
    <label className="promo-field">
      {label}
      <input
        type="number"
        step="any"
        disabled={disabled}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? feedbackId : undefined}
        min={min}
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={() => {
          const n = Number(draft);
          const valid = draft.trim() !== "" && Number.isFinite(n) && n >= min && n <= max;
          setInvalid(!valid);
          if (valid && n !== value) onCommit(n);
        }}
      />
      {invalid && (
        <span id={feedbackId} role="alert" className="promo-error">
          {t("promoLayout.numberRange", { min, max })}
        </span>
      )}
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
  setInvalidFields: InvalidFieldCount;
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
  setInvalidFields,
  busy,
  locked,
  textRef,
  choosePhoto,
  updateCrop,
  change,
}: SelectionFieldsProps) {
  const { t } = useTranslation();
  const msg = (key: string) => t(`promoLayout.${key}`);
  const style = current?.type === "text" ? normalizeTextStyle(current) : undefined;
  return (
    <InvalidFieldsContext.Provider value={setInvalidFields}>
      {current && (
        <details className="promo-format" key={current.id}>
          <summary aria-label={msg("format")} title={msg("format")} className="promo-disclosure"><Type size={16} aria-hidden="true" /></summary>
          <div className="promo-grid-fields">
            {"rotation" in current && (
              <Field
                key={current.rotation + "-angle"}
                label={t("canvas.rotation")}
                value={current.rotation}
                min={-360}
                max={360}
                disabled={locked}
                onCommit={(rotation) => change(ids, { rotation })}
              />
            )}
            <Field
              key={current.opacity + "-opacity"}
              label={t("canvas.opacity") + " %"}
              value={Math.round(current.opacity * 100)}
              min={0}
              max={100}
              disabled={locked}
              onCommit={(pct) => change(ids, { opacity: pct / 100 })}
            />
            {current.type === "text" && (
              <label>
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={!!current.wrapText}
                  onChange={(e) => change(ids, { wrapText: e.target.checked })}
                />{" "}
                {msg("wrapText")}
              </label>
            )}
            {style && (
              <>
                <label className="promo-field">
                  {t("canvas.fontFamily")}
                  <select
                    disabled={locked}
                    value={style.fontFamily}
                    onChange={(e) => change(ids, { fontFamily: e.target.value })}
                  >
                    {CANVAS_FONTS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {t("canvas." + f.label)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="promo-field">
                  {t("canvas.textAlign")}
                  <select
                    disabled={locked}
                    value={style.textAlign}
                    onChange={(e) => change(ids, { textAlign: e.target.value as typeof style.textAlign })}
                  >
                    {(["left", "center", "right"] as const).map((a, i) => (
                      <option key={a} value={a}>
                        {t("canvas." + ["textAlignLeft", "textAlignCenter", "textAlignRight"][i])}
                      </option>
                    ))}
                  </select>
                </label>
                <IconButton
                  icon={Bold}
                  label={t("canvas.bold")}
                  disabled={locked}
                  aria-pressed={style.fontWeight === "bold"}
                  onClick={() => change(ids, { fontWeight: style.fontWeight === "bold" ? "normal" : "bold" })}
                />
                <IconButton
                  icon={Italic}
                  label={t("canvas.italic")}
                  disabled={locked}
                  aria-pressed={style.fontStyle === "italic"}
                  onClick={() =>
                    change(ids, { fontStyle: style.fontStyle === "italic" ? "normal" : "italic" })
                  }
                />
                <Field
                  key={style.letterSpacing + "-tracking"}
                  label={t("canvas.letterSpacing")}
                  value={style.letterSpacing}
                  min={-32}
                  max={128}
                  disabled={locked}
                  onCommit={(letterSpacing) => change(ids, { letterSpacing })}
                />
                <Field
                  key={style.lineHeight + "-leading"}
                  label={t("canvas.lineHeight")}
                  value={style.lineHeight}
                  min={0.5}
                  max={5}
                  disabled={locked}
                  onCommit={(lineHeight) => change(ids, { lineHeight })}
                />
              </>
            )}
          </div>
        </details>
      )}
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
          <IconButton
            icon={ImagePlus}
            label={msg("photo")}
            size={15}
            className="promo-source-button"
            disabled={busy || locked}
            onClick={choosePhoto}
          />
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
            <option value="fill">{msg("stretch")}</option>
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
          min={bounds.x - content.frame.x - 8192}
          max={bounds.x - content.frame.x + 8192}
          value={Math.round(bounds.x - content.frame.x)}
          disabled={locked}
          onCommit={(x) => change(ids, { dx: x + content.frame.x - bounds.x })}
        />
        <Field
          key={`y-${ids.join()}-${bounds.y}`}
          label="Y"
          min={bounds.y - content.frame.y - 8192}
          max={bounds.y - content.frame.y + 8192}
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
    </InvalidFieldsContext.Provider>
  );
}
