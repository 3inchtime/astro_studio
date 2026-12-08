import { Archive, ArchiveRestore, Loader2, Power, Undo2, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { create } from "zustand";
import { onOperationProgress } from "../../lib/operationEvents";
import {
  createBackup,
  inspectBackup,
  restoreBackup,
  rollbackLibrary,
  canRollbackLibrary,
  cancelLibraryOperation,
  type BackupInspection,
  type LibraryResult,
} from "../../features/library/commands";
import { relaunchApp } from "../../lib/api";
import ConfirmDialog from "../common/ConfirmDialog";
interface BackupState {
  inspection: BackupInspection | null;
  inspecting: boolean;
  busy: boolean;
  id: string | null;
  status: string | null;
  error: string | null;
  completed: number;
  total: number;
}
export const useBackupState = create<BackupState>(() => ({
  inspection: null,
  inspecting: false,
  busy: false,
  id: null,
  status: null,
  error: null,
  completed: 0,
  total: 0,
}));
function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return JSON.stringify(error);
}
async function runBackupOperation(run: (id: string) => Promise<LibraryResult>) {
  if (useBackupState.getState().busy) return;
  const id = crypto.randomUUID();
  useBackupState.setState({
    busy: true,
    id,
    error: null,
    status: null,
    completed: 0,
    total: 0,
  });
  let unlisten: (() => void) | undefined;
  try {
    unlisten = await onOperationProgress(id, ({ completed, total }) => {
      useBackupState.setState({ completed, total });
    });
    const result = await run(id);
    useBackupState.setState({ status: result.status });
    if (result.status === "restart_required") await relaunchApp();
  } catch (error) {
    if (errorText(error) === "operation_cancelled")
      useBackupState.setState({ status: "cancelled" });
    else useBackupState.setState({ error: errorText(error) });
  } finally {
    unlisten?.();
    useBackupState.setState({ busy: false, id: null });
  }
}
export async function runBackupInspection() {
  if (useBackupState.getState().busy) return;
  const id = crypto.randomUUID();
  useBackupState.setState({
    busy: true,
    inspecting: true,
    id,
    error: null,
    status: null,
    inspection: null,
    completed: 0,
    total: 0,
  });
  try {
    const inspection = await inspectBackup(id);
    useBackupState.setState({ inspection });
  } catch (error) {
    if (errorText(error) === "operation_cancelled")
      useBackupState.setState({ status: "cancelled" });
    else useBackupState.setState({ error: errorText(error) });
  } finally {
    useBackupState.setState({ busy: false, inspecting: false, id: null });
  }
}
export default function LibraryBackupPanel() {
  const { t } = useTranslation();
  const state = useBackupState();
  const { inspection, inspecting } = state;
  const setInspection = (inspection: BackupInspection | null) =>
    useBackupState.setState({ inspection });
  const [rollback, setRollback] = useState(false);
  const [canRollback, setCanRollback] = useState(false);
  useEffect(() => {
    let active = true;
    void canRollbackLibrary()
      .then((value) => {
        if (active) setCanRollback(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const disabled =
    state.busy || inspecting || state.status === "restart_required";
  return (
    <section
      className="settings-preference"
      aria-labelledby="backup-title"
    >
      <div>
      <h2
        id="backup-title"
        className="mb-2 text-base font-semibold text-foreground"
      >
        {t("backup.title")}
      </h2>
      <p className="text-xs leading-relaxed text-muted">
        {t("backup.description")}
      </p>
      </div>
      <div className="flex flex-col items-start gap-2">
        <IconButton showLabel
          icon={Archive}
          label={t("backup.create")}
          className="studio-control focus-ring rounded-lg px-3 py-2 text-sm"
          disabled={disabled}
          onClick={() => void runBackupOperation(createBackup)}
        />
        <p className="mt-2 text-xs text-muted">{t("backup.restoreWarning")}</p>
        <IconButton showLabel
          icon={inspecting ? Loader2 : ArchiveRestore}
          label={inspecting ? t("backup.checking") : t("backup.restore")}
          className="studio-control focus-ring rounded-lg px-3 py-2 text-sm"
          disabled={disabled}
          onClick={() => void runBackupInspection()}
        />
        {canRollback && (
          <IconButton showLabel
            icon={Undo2}
            label={t("backup.rollback")}
            className="studio-control focus-ring rounded-lg px-3 py-2 text-sm"
            disabled={disabled}
            onClick={() => setRollback(true)}
          />
        )}
        {state.id && (
          <IconButton
            icon={X}
            label={t("backup.cancel")}
            className="studio-control focus-ring rounded-lg px-3 py-2 text-sm"
            onClick={() =>
              void cancelLibraryOperation(state.id!).catch((error) =>
                useBackupState.setState({ error: errorText(error) }),
              )
            }
          />
        )}
      </div>
      {state.busy && (
        <div role="status" className="mt-3 text-sm text-muted">
          {t("backup.working")}
          {state.total > 0 && (
            <>
              <span className="ml-2 tabular-nums">
                {state.completed} / {state.total}
              </span>
              <progress
                className="mt-2 block w-full"
                max={state.total}
                value={state.completed}
                aria-label={t("backup.progress")}
              />
            </>
          )}
        </div>
      )}
      {state.status && (
        <p role="status" className="mt-3 text-sm text-muted">
          {t(`backup.${state.status}`)}
        </p>
      )}
      {state.error && (
        <p role="alert" className="mt-3 break-words text-sm text-error">
          {state.error}
        </p>
      )}
      {state.status === "restart_required" && (
        <IconButton
          icon={Power}
          label={t("backup.restart")}
          className="studio-control focus-ring mt-2 rounded-lg px-3 py-2 text-sm"
          onClick={() =>
            void relaunchApp().catch((error) => useBackupState.setState({ error: errorText(error) }))
          }
        />
      )}
      <ConfirmDialog
        open={inspection !== null}
        title={t("backup.confirmRestore")}
        description={
          inspection
            ? `${t("backup.restoreWarning")} ${t("backup.counts", { projects: inspection.manifest.projects, images: inspection.manifest.images, canvases: inspection.manifest.canvases })}`
            : ""
        }
        confirmLabel={t("backup.confirmRestore")}
        cancelLabel={t("backup.cancel")}
        loading={state.busy}
        onCancel={() => setInspection(null)}
        onConfirm={() => {
          if (inspection) {
            const token = inspection.token;
            setInspection(null);
            void runBackupOperation((id) => restoreBackup(token, id));
          }
        }}
      />
      <ConfirmDialog
        open={rollback}
        title={t("backup.rollback")}
        description={t("backup.rollbackWarning")}
        confirmLabel={t("backup.rollback")}
        cancelLabel={t("backup.cancel")}
        onCancel={() => setRollback(false)}
        onConfirm={() => {
          setRollback(false);
          void runBackupOperation(rollbackLibrary);
        }}
      />
    </section>
  );
}
