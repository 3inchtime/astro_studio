import { Clock3, Image as ImageIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { GenerationJobStage } from "../../features/generation/commands";

const stageLabels: Partial<Record<GenerationJobStage, string>> = {
  queued: "generationDesign.queued",
  preparing: "generationDesign.preparing",
  provider_request: "studio.generationWaiting",
  retry_backoff: "generationDesign.retry_backoff",
  response_ready: "generationDesign.response_ready",
  local_processing: "generationDesign.local_processing",
  startup_reconciliation: "generationDesign.recovering",
  legacy_response_recovery: "generationDesign.recovering",
};

export default function GenerationLoadingScene({ stage, preview, height }: {
  stage?: GenerationJobStage;
  preview?: string;
  height?: number;
}) {
  const { t } = useTranslation();
  const label = (stage && stageLabels[stage]) || "generate.generating";
  return (
    <div className="proof-waiting" style={{ height }}>
      {preview
        ? <img src={preview} alt={t("generate.advanced.partialImages")} />
        : <ImageIcon className="proof-pending-image" size={36} strokeWidth={1} aria-hidden />}
      <div role="status" className="proof-job-stage">
        <Clock3 aria-hidden size={16} />
        {t(label)}
      </div>
    </div>
  );
}
