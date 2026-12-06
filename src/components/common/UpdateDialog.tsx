import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Download, Power, Clock, RotateCw, LoaderCircle, AlertCircle, CheckCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton } from "./IconButton";
import type { UpdateMetadata, DownloadEvent } from "../../lib/api";
import { installUpdate, relaunchApp } from "../../lib/api";

interface UpdateDialogProps {
  open: boolean;
  update: UpdateMetadata | null;
  onClose: () => void;
}

type UpdateStatus = "idle" | "downloading" | "finished" | "error";

export default function UpdateDialog({ open, update, onClose }: UpdateDialogProps) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [progress, setProgress] = useState({ downloaded: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);

  const handleDownload = useCallback(async () => {
    if (!update) return;

    setStatus("downloading");
    setError(null);

    try {
      await installUpdate((event: DownloadEvent) => {
        switch (event.event) {
          case "Started":
            setProgress({
              downloaded: 0,
              total: event.data.contentLength ?? 0,
            });
            break;
          case "Progress":
            setProgress((prev) => ({
              ...prev,
              downloaded: event.data.totalDownloaded,
            }));
            break;
          case "Finished":
            // Verified download completion still precedes canvas flushing and installation.
            break;
        }
      });
      setStatus("finished");
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [update]);

  const handleRelaunch = useCallback(async () => {
    try {
      await relaunchApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const handleClose = useCallback(() => {
    if (status === "downloading") return;
    onClose();
  }, [status, onClose]);

  const dialogRef = useDialogFocus({ open: open && !!update, onClose: handleClose, busy: status === "downloading" });

  if (!update) return null;

  const progressPercent = progress.total > 0
    ? Math.round((progress.downloaded / progress.total) * 100)
    : 0;

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center studio-modal-backdrop px-4"
          onClick={handleClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="studio-floating-panel studio-dialog w-full max-w-md rounded-xl p-5"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-dialog-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="update-dialog-title"
                  className="text-base font-semibold tracking-tight text-foreground"
                >
                  {t("update.title")}
                </h2>
                <p className="mt-1 text-body-sm text-muted">
                  {t("update.available", { version: update.version })}
                </p>
              </div>
              {status !== "downloading" && (
                <IconButton icon={X} label={t("update.close")} onClick={handleClose} className="studio-control-subtle" />
              )}
            </div>

            {update.body && (
              <div className="mt-4 max-h-[200px] overflow-y-auto rounded-[10px] border border-border-subtle bg-subtle/30 p-3">
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                  {update.body}
                </p>
              </div>
            )}

            {status === "downloading" && (
              <div className="mt-5">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>{t("update.downloading")}</span>
                  <span>
                    {progress.total > 0
                      ? `${formatBytes(progress.downloaded)} / ${formatBytes(progress.total)}`
                      : formatBytes(progress.downloaded)}
                  </span>
                </div>
                <progress
                  aria-label={t("update.downloading")}
                  value={progress.total > 0 ? progress.downloaded : undefined}
                  max={progress.total || undefined}
                  className="mt-2 block h-2 w-full accent-primary"
                />
                {progress.total > 0 && (
                  <p className="mt-1 text-center text-xs text-muted">
                    {progressPercent}%
                  </p>
                )}
              </div>
            )}

            {status === "finished" && (
              <div role="status" className="mt-4 flex items-center gap-2 rounded-lg border border-border bg-subtle px-3 py-2">
                <CheckCircle size={16} className="text-success" />
                <p className="text-xs text-success">
                  {t("update.downloadComplete")}
                </p>
              </div>
            )}

            {status === "error" && error && (
              <div className="mt-4 flex items-start gap-2 rounded-[10px] border border-error/15 bg-error/8 px-3 py-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0 text-error" />
                <p className="text-xs text-error">{error}</p>
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              {status === "idle" && (
                <>
                  <IconButton showLabel icon={Clock} label={t("update.later")} onClick={handleClose} className="studio-control" />
                  <IconButton showLabel icon={Download} label={t("update.download")} onClick={handleDownload} className="studio-control-primary" />
                </>
              )}

              {status === "downloading" && (
                <IconButton showLabel icon={LoaderCircle} label={t("update.downloading")} disabled className="studio-control-primary" />
              )}

              {status === "finished" && (
                <IconButton showLabel icon={Power} label={t("update.relaunch")} onClick={handleRelaunch} className="studio-control-primary" />
              )}

              {status === "error" && (
                <>
                  <IconButton showLabel icon={X} label={t("update.close")} onClick={handleClose} className="studio-control" />
                  <IconButton showLabel icon={RotateCw} label={t("update.retry")} onClick={handleDownload} className="studio-control-primary" />
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
