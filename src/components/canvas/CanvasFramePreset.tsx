import { useTranslation } from "react-i18next";
import { FRAME_ASPECTS } from "../../lib/framePresets";

interface Props {
  aspect?: string;
  label: string;
  onChange: (aspect: string) => void;
}

export default function CanvasFramePreset({ aspect = "1:1", label, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <select
      aria-label={label}
      title={label}
      className="canvas-frame-preset studio-input focus-ring"
      value={FRAME_ASPECTS.includes(aspect) ? aspect : "custom"}
      onChange={event => onChange(event.target.value)}
    >
      {FRAME_ASPECTS.map(ratio => <option key={ratio}>{ratio}</option>)}
      <option value="custom">{t("canvas.customAspect")}</option>
    </select>
  );
}
