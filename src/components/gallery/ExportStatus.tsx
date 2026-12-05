import type { ReactNode } from "react";
import { IconButton } from "../common/IconButton";
import { ChevronDown, RotateCcw, Square, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useExportStore } from "../../lib/exportStore";
export default function ExportStatus() {
  const { t } = useTranslation();
  const state = useExportStore();
  if (!state.busy && !state.result && !state.error) return null;
  const button =
    "studio-control focus-ring min-h-9 rounded-lg px-3 py-2 text-xs font-medium";
  return (
    <aside
      aria-label={t("export.status", { defaultValue: "Image export" })}
      className="studio-floating-panel fixed bottom-4 right-4 z-[80] max-h-[50vh] w-[min(360px,calc(100vw-2rem))] overflow-y-auto rounded-xl p-4"
    >
      <p role="status" className="text-sm font-medium text-foreground">
        {state.busy
          ? state.total === 0
            ? t("export.preparing", { defaultValue: "Preparing export…" })
            : t("export.progress", {
                completed: state.completed,
                total: state.total,
                defaultValue: "Exporting {{completed}} / {{total}} images…",
              })
          : t("export.completed", {
              completed: state.completed,
              total: state.total,
              defaultValue: "Exported {{completed}} / {{total}} images",
            })}
      </p>
      {state.result?.cancelled && (
        <p className="mt-2 text-xs text-muted">
          {t("export.cancelled", {
            defaultValue: "Export stopped. Completed files are kept.",
          })}
        </p>
      )}
      {state.error && (
        <p role="alert" className="mt-2 text-xs text-error">
          {t(`export.${state.error}`, {
            defaultValue: "Export could not finish. Completed files are kept.",
          })}
        </p>
      )}
      {!!state.result?.failed.length && (
        <ExportDetails label={t("export.failed", {
              count: state.result.failed.length,
              defaultValue: "{{count}} image(s) need attention",
            })}>
          <ul className="mt-2 space-y-2">
            {state.result.failed.map((failure) => (
              <li key={failure.image_id} className="break-all">
                {failure.image_id} ·{" "}
                {t(`export.codes.${failure.code}`, {
                  defaultValue: "Could not export this image",
                })}
              </li>
            ))}
          </ul>
        </ExportDetails>
      )}
      {!!state.result?.cancelled_image_ids.length && (
        <ExportDetails label={t("export.cancelledItems", {
              count: state.result.cancelled_image_ids.length,
              defaultValue: "{{count}} image(s) cancelled",
            })}>
          <ul className="mt-2 space-y-2">
            {state.result.cancelled_image_ids.map((id) => (
              <li key={id} className="break-all">
                {id}
              </li>
            ))}
          </ul>
        </ExportDetails>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {state.busy ? (
          <IconButton
            className={button}
            onClick={() => void state.cancel()}
            icon={Square}
            label={t("export.stop", { defaultValue: "Stop export" })}
          />
        ) : (
          <>
            {state.result?.retry_token && (
              <IconButton
                className={button}
                onClick={() => void state.retry()}
                icon={RotateCcw}
                label={t("export.retry", { defaultValue: "Retry remaining images" })}
              />
            )}
            <IconButton
              className={button}
              onClick={state.dismiss}
              icon={X}
              label={t("export.dismiss", { defaultValue: "Dismiss" })}
            />
          </>
        )}
      </div>
    </aside>
  );
}

function ExportDetails({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="relative mt-3 text-xs text-muted">
      <p className="flex min-h-8 items-center pe-9">{label}</p>
      <details className="group">
        <summary
          aria-label={label}
          title={label}
          className="focus-ring absolute end-0 top-0 grid h-8 w-8 cursor-pointer list-none place-items-center rounded-md hover:bg-subtle [&::-webkit-details-marker]:hidden"
        >
          <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
        </summary>
        {children}
      </details>
    </section>
  );
}
