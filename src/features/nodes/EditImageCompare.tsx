import { useState, type CSSProperties } from "react";
import { ChevronsLeftRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import WorkflowImage from "./WorkflowImage";
import "./editImageCompare.css";

export default function EditImageCompare({ originals, result, comparing = true, onAspectRatio }: {
  originals: readonly string[];
  result: string;
  comparing?: boolean;
  onAspectRatio?: (ratio: number) => void;
}) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState("");
  const [split, setSplit] = useState(50);
  const original = originals.includes(chosen) ? chosen : originals[0];
  if (!original || !result) return null;

  return <div className="edit-image-compare">
    <div className="edit-image-compare-stage" style={{ "--split": `${split}%` } as CSSProperties}>
      <div className="edit-image-compare-layer">
        <WorkflowImage key={result} path={result} alt={t("nodes.editCompare.result")} onAspectRatio={onAspectRatio} />
      </div>
      {comparing && <>
        <div className="edit-image-compare-layer edit-image-compare-original">
          <WorkflowImage key={original} path={original} alt={t("nodes.editCompare.original")} />
        </div>
        <div className="edit-image-compare-divider" aria-hidden="true">
          <ChevronsLeftRight size={24} />
        </div>
        <div className="edit-image-compare-labels">
          {originals.length > 1 ? <select value={original} aria-label={t("nodes.editCompare.original")}
            onChange={event => setChosen(event.target.value)}>
            {originals.map((path, index) => <option key={index} value={path}>
              {t("nodes.editCompare.originalNumber", { n: index + 1 })}
            </option>)}
          </select> : <span>{t("nodes.editCompare.original")}</span>}
          <span>{t("nodes.editCompare.result")}</span>
        </div>
        <input type="range" min="0" max="100" value={split}
          aria-label={t("nodes.editCompare.slider")} aria-valuetext={`${split}%`}
          onChange={event => setSplit(event.target.valueAsNumber)} />
      </>}
    </div>
  </div>;
}
