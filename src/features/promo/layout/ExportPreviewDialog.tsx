import { IconButton } from "../../../components/common/IconButton";
import { Download, FileCheck2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDialogFocus } from "../../../hooks/useDialogFocus";

export function ExportPreviewDialog({
  series,
  onExport,
  onClose,
}: {
  series: boolean;
  onExport: (apply: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const ref = useDialogFocus({ open: true, onClose });
  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-black/40 p-4">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="promo-export-title"
        aria-describedby="promo-export-preview"
        tabIndex={-1}
        className="studio-floating-panel grid max-w-md gap-4 rounded-xl p-5"
      >
        <h2 id="promo-export-title" className="font-semibold">
          {t(series ? "promoLayout.exportSeries" : "promoLayout.export")}
        </h2>
        <p id="promo-export-preview">{t("promoLayout.exportPreviewHint")}</p>
        <div className="promo-inline-tools">
          <IconButton icon={FileCheck2} label={t("promoLayout.applyExport")} className="promo-primary" onClick={() => onExport(true)} />
          <IconButton icon={Download} label={t("promoLayout.confirmedExport")} onClick={() => onExport(false)} />
          <IconButton icon={X} label={t("projectDialog.cancel")} onClick={onClose} />
        </div>
      </div>
    </div>
  );
}
