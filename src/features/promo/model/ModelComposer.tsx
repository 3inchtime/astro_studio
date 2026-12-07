import { ImagePlus, ScanLine, LoaderCircle, WandSparkles, X } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "../../../components/common/IconButton";
import { toAssetUrl } from "../../../lib/desktop";
import type { ReferenceView } from "./types";
import type { ModelStrings } from "./strings";

interface Props {
  words: ModelStrings;
  instruction: string;
  references: ReferenceView[];
  servicePicker?: ReactNode;
  busy: boolean;
  onInstruction: (value: string) => void;
  onBlur: () => void;
  onAdd: () => void;
  onRemove: (ref: ReferenceView) => void;
  onGenerate: () => void;
  onReview?: () => void;
}

export function ModelComposer({ words: t, references, instruction, busy, servicePicker, onInstruction,
  onBlur, onAdd, onRemove, onGenerate, onReview }: Props) {
  const canSubmit = !busy && references.length <= 8 && (!!instruction.trim() || references.length > 0);
  return (
    <form className="model-composer" onSubmit={e => { e.preventDefault(); if (canSubmit) onGenerate(); }}>
      <label className="model-brief">
        <span>{t.describeModel}</span>
        <textarea value={instruction} rows={4} disabled={busy} placeholder={t.briefExample}
          onChange={e => onInstruction(e.target.value)} onBlur={onBlur} />
      </label>
      <div className="model-composer-photos">
        <div className="model-photos-heading"><span>{t.references}</span><small>{references.length} / 8</small></div>
        <div className="model-composer-strip">
          {references.map((ref, index) => {
            const name = ref.image.name || t.reference + " " + (index + 1);
            return <div className="model-composer-photo" key={ref.id}>
              <img src={toAssetUrl(ref.image.path)} alt={name} />
              <IconButton icon={X} size={12} disabled={busy} label={t.remove + " · " + name} onClick={() => onRemove(ref)} />
            </div>;
          })}
          <IconButton icon={ImagePlus} label={t.add + " · " + t.references}
            disabled={busy || references.length >= 8} onClick={onAdd} />
        </div>
        {references.length > 8 && <small role="alert">{t.referenceLimit}</small>}
      </div>
      {servicePicker && <fieldset className="model-composer-service" disabled={busy}>{servicePicker}</fieldset>}
      <IconButton type="submit" showLabel icon={busy ? LoaderCircle : WandSparkles} className="model-primary"
        label={busy ? t.generatingDraft : t.generateDraft} disabled={!canSubmit} />
      {onReview && <IconButton type="button" showLabel icon={ScanLine} label={t.reviewCurrentDraft} disabled={busy} onClick={onReview} />}
    </form>
  );
}
