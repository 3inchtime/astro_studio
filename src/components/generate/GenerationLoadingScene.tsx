import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function GenerationLoadingScene() {
  const { t } = useTranslation();

  return (
    <div
      className="proof-waiting flex min-h-48 w-full items-center justify-center gap-3 border border-border-subtle bg-surface-muted p-5"
      role="status"
      aria-live="polite"
    >
      <Loader2
        size={18}
        className="shrink-0 animate-spin text-primary motion-reduce:animate-none"
        aria-hidden="true"
      />
      <div>
        <p className="text-sm font-medium text-foreground">
          {t("studio.generationWaiting", {
            defaultValue: "Waiting for image provider",
          })}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {t("studio.generationWaitingHint", {
            defaultValue:
              "Your request is processing. Images will appear when ready.",
          })}
        </p>
      </div>
    </div>
  );
}
