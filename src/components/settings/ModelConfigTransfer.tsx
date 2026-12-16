import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Upload, TriangleAlert, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import type { ImageModel } from "../../types";
import {
  exportModelConfig, finishModelImport, inspectModelConfig, type ModelConfigPreview,
} from "../../features/settings/commands";

type Props = {
  disabled: boolean;
  onImported: (model: ImageModel) => void;
};

export function ModelConfigTransfer({ disabled, onImported }: Props) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<"export" | ModelConfigPreview | null>(null);
  const [includeKeys, setIncludeKeys] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);
  const exporting = dialog === "export";
  const ref = useDialogFocus({ open: !!dialog, busy, onClose: close });

  function close() {
    if (dialog && dialog !== "export") void finishModelImport(dialog.token, false).catch(() => {});
    setDialog(null);
  }

  function summary(data: ModelConfigPreview) {
    return t("credentials.summary", { providers: data.providers, services: data.services, keys: data.keys });
  }

  async function run(action: "inspect" | "confirm") {
    setFeedback(null);
    setBusy(true);
    try {
      if (action === "inspect") {
        setDialog(await inspectModelConfig());
        return;
      }
      if (!dialog) return;
      if (dialog === "export") {
        const result = await exportModelConfig(includeKeys);
        if (!result) return;
        setFeedback({ error: false, message: t("credentials.exported") + " " + summary(result) });
      } else {
        const model = await finishModelImport(dialog.token, true);
        if (!model) throw new Error();
        onImported(model);
        setFeedback({ error: false, message: t("credentials.imported") + " " + summary(dialog) });
      }
      setDialog(null);
    } catch (error) {
      const code = typeof error === "string" && ["large", "invalid", "version", "empty", "busy"].includes(error)
        ? error : "failed";
      setDialog(null);
      setFeedback({ error: true, message: t("credentials." + code) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2" aria-busy={busy}>
        <IconButton showLabel icon={Upload} label={t("credentials.importConfig")} className="studio-control"
          disabled={disabled || busy} onClick={() => void run("inspect")} />
        <IconButton showLabel icon={Download} label={t("credentials.exportConfig")} className="studio-control"
          disabled={disabled || busy} onClick={() => { setFeedback(null); setIncludeKeys(false); setDialog("export"); }} />
      </div>
      {feedback && <p role={feedback.error ? "alert" : "status"}
        className={`basis-full text-sm ${feedback.error ? "text-error" : "text-success"}`}>{feedback.message}</p>}
      {dialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center studio-modal-backdrop px-4"
          onClick={() => { if (!busy) close(); }}>
          <div ref={ref} role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="transfer-title" aria-busy={busy}
            className="studio-floating-panel studio-dialog w-full max-w-md rounded-xl outline-none"
            onClick={event => event.stopPropagation()}>
            <div className="space-y-4 p-5 text-sm leading-relaxed">
              <h2 id="transfer-title" className="text-body-lg font-semibold text-foreground">
                {t(exporting ? "credentials.exportConfig" : "credentials.importConfig")}
              </h2>
              {dialog === "export" ? (
                <>
                  <p className="text-muted">{t("credentials.scope")}</p>
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                    <input type="checkbox" checked={includeKeys} disabled={busy}
                      className="focus-ring size-4" onChange={e => setIncludeKeys(e.target.checked)} />
                    {t("credentials.includeKeys")}
                  </label>
                  {includeKeys ? (
                    <p role="alert" className="flex items-start gap-2 rounded-lg border border-error/25 bg-error/5 p-3 text-error">
                      <TriangleAlert className="mt-0.5 shrink-0" size={16} aria-hidden="true" />
                      {t("credentials.plaintext")}
                    </p>
                  ) : <p className="text-muted">{t("credentials.withoutKeys")}</p>}
                </>
              ) : (
                <>
                  <p className="text-foreground">{summary(dialog)}</p>
                  <ul className="max-h-32 space-y-1 overflow-auto rounded-lg border border-border-subtle p-3 font-mono text-xs text-foreground">
                    {dialog.origins.map(origin => <li className="break-all" key={origin}>{origin}</li>)}
                  </ul>
                  <p className="text-muted">{t("credentials.merge")}</p>
                  {!dialog.keys && <p className="text-muted">{t("credentials.withoutKeys")}</p>}
                </>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border-subtle px-5 py-3">
              <IconButton showLabel icon={X} label={t("settings.llm.cancel")} className="studio-control"
                onClick={close} disabled={busy} />
              <IconButton showLabel icon={exporting ? Download : Upload}
                label={t(exporting ? includeKeys ? "credentials.exportPlain" : "credentials.exportConfig" : "credentials.confirmImport")}
                className={exporting && includeKeys ? "studio-control-danger" : "studio-control-primary"}
                onClick={() => void run("confirm")} disabled={busy} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
