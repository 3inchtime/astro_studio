import { restoreDestination } from "../../features/collections/restoreDestination";
import { trashDeletionError } from "../../lib/trashDeletionError";
import { IconButton } from "../common/IconButton";
import { ArchiveRestore, Check, FolderHeart, ListChecks, ListX, RotateCcw, Shredder, Trash2, X } from "lucide-react";
import ExportSelectionAction from "./ExportSelectionAction";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { addImageToFolders, deleteGeneration, getFolders, permanentlyDeleteGeneration, restoreGeneration } from "../../lib/api";
import { runGenerationBatch, selectLoadedGenerations, type CollectionAction as Action } from "../../lib/collectionBatch";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { emitFavoritesChanged } from "../../features/collections/events";
import type { Folder, GenerationResult } from "../../types";

const actionIcons = { favorite: FolderHeart, delete: Trash2, restore: ArchiveRestore, purge: Shredder };

interface Props {
  children?: React.ReactNode;
  scope?: "active" | "trash";
  rows: GenerationResult[];
  selectionMode?: boolean;
  selectedIds: Set<string>;
  onSelectLoaded: () => void;
  onClear: () => void;
  onRestored?: (destinations: string[]) => void;
  onSucceeded: (ids: string[], kind: Action) => void;
}

export default function CollectionBatchActions({ rows, children, scope = "active", selectionMode = false, selectedIds, onSelectLoaded, onClear, onSucceeded, onRestored }: Props) {
  const { t } = useTranslation();
  const [action, setAction] = useState<Action | null>(null);
  const [targets, setTargets] = useState<GenerationResult[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [folderIds, setFolderIds] = useState<string[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [folderError, setFolderError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState(new Map<string, unknown>());
  const failedCount = failures.size;
  const busyRef = useRef(false);
  const checkpoints = useRef(new Set<string>());
  const close = () => { if (!busyRef.current) setAction(null); };
  const dialogRef = useDialogFocus({ open: action !== null, onClose: close, busy });

  async function loadFolders() {
    setLoadingFolders(true);
    setFolderError(false);
    try { setFolders(await getFolders()); }
    catch { setFolderError(true); }
    finally { setLoadingFolders(false); }
  }
  useEffect(() => { if (action === "favorite") void loadFolders(); }, [action]);

  function begin(kind: Action) {
    checkpoints.current = new Set();
    setTargets(selectLoadedGenerations(rows, selectedIds));
    setFolderIds([]);
    setFailures(new Map());
    setAction(kind);
  }
  async function confirm() {
    if (!action || busyRef.current || (action === "favorite" && (!folderIds.length || loadingFolders || folderError))) return;
    busyRef.current = true;
    setBusy(true);
    const destinations = new Set<string>();
    const operations: Record<Action, (id: string) => Promise<void>> = {
      favorite: id => addImageToFolders(id, folderIds),
      delete: id => deleteGeneration(id),
      restore: async id => {
        const destination = await restoreGeneration(id);
        destinations.add(restoreDestination(destination, t));
      },
      purge: id => permanentlyDeleteGeneration(id),
    };
    const outcome = await runGenerationBatch(targets, action, operations[action], checkpoints.current);
    if (action === "favorite" && checkpoints.current.size > 0) emitFavoritesChanged();
    if (destinations.size) onRestored?.([...destinations]);
    onSucceeded(outcome.succeeded, action);
    setTargets((current) => current.filter((row) => outcome.failed.has(row.generation.id)));
    setFailures(outcome.failed);
    busyRef.current = false;
    setBusy(false);
    if (!outcome.failed.size) setAction(null);
  }

  const labels: Record<Action, string> = {
    favorite: t("studio.collection.bulkFavorite", { defaultValue: "Add to folders" }),
    delete: t("studio.collection.bulkDelete", { defaultValue: "Move to trash" }),
    restore: t("trash.bulkRestore", { defaultValue: "Restore selected" }),
    purge: t("trash.bulkPurge", { defaultValue: "Permanently delete selected" }),
  };
  const descriptions: Record<Action, string> = {
    delete: t("studio.collection.deleteAllImages", { defaultValue: "All images in these generation records will move to trash." }),
    favorite: t("studio.collection.favoriteAllImages", { defaultValue: "Add every image in these generation records to the selected folders." }),
    restore: t("trash.bulkRestoreHint", { defaultValue: "Return these generation records and their images to the library." }),
    purge: t("studio.trash.cannotUndo", { defaultValue: "These files will be removed from your device. This cannot be undone." }),
  };
  const available: Action[] = scope === "trash" ? ["restore", "purge"] : ["favorite", "delete"];
  const buttonClass = "studio-control focus-ring min-h-9 rounded-lg px-3 text-xs font-medium disabled:opacity-40";
  return <>
    {(selectionMode || selectedIds.size > 0) && <div className="proof-batch flex min-h-12 shrink-0 flex-wrap items-center gap-2 py-2">
      <IconButton
        type="button"
        disabled={!rows.length}
        onClick={onSelectLoaded}
        className={buttonClass}
        icon={ListChecks}
        label={t("studio.collection.selectVisible", { defaultValue: "Select all visible" })}
      />
      <span aria-live="polite" className="text-xs text-muted">{t("studio.collection.selectedCount", { count: selectedIds.size, defaultValue: "{{count}} generation record(s) selected" })}</span>
      {children}
      {selectedIds.size > 0 && <>
        {scope === "active" && <ExportSelectionAction rows={rows} selectedIds={selectedIds} />}
        {available.map(kind => <IconButton
          type="button"
          key={kind}
          onClick={() => begin(kind)}
          className={`${buttonClass} ${kind === "delete" || kind === "purge" ? "text-error" : ""}`}
          icon={actionIcons[kind]}
          label={labels[kind]}
        />)}
        <IconButton
          type="button"
          onClick={onClear}
          className={buttonClass}
          icon={ListX}
          label={t("studio.collection.clearSelection", { defaultValue: "Clear selection" })}
        />
      </>}
    </div>}
    {action && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={labels[action]} aria-busy={busy} tabIndex={-1} className="studio-floating-panel flex max-h-[calc(100dvh-32px)] w-full max-w-sm flex-col rounded-xl p-5 outline-none">
        <h2 className="text-base font-semibold text-foreground">{t("studio.collection.batchCount", { count: targets.length, defaultValue: "{{count}} generation record(s)" })}</h2>
        <p className="mt-2 text-sm text-muted">{descriptions[action]}</p>
        {action === "favorite" && <div className="mt-4 min-h-0 overflow-y-auto">
          {loadingFolders && <p role="status" className="text-sm text-muted">{t("studio.folder.loading", { defaultValue: "Loading folders…" })}</p>}
          {folderError && <div role="alert"><p className="text-sm text-error">{t("studio.folder.loadFailed", { defaultValue: "Could not load folders. Retry to make changes." })}</p><IconButton
            className={buttonClass}
            onClick={() => void loadFolders()}
            icon={RotateCcw}
            label={t("studio.folder.retry", { defaultValue: "Retry" })}
          /></div>}
          {!loadingFolders && !folderError && folders.length === 0 && <p className="text-sm text-muted">{t("studio.collection.createFolderFirst", { defaultValue: "Create a folder in Favorites before adding images." })}</p>}
          {folders.map((folder) => <label key={folder.id} className="flex min-h-9 items-center gap-2 text-sm text-foreground"><input type="checkbox" disabled={busy || failedCount > 0} checked={folderIds.includes(folder.id)} onChange={(event) => setFolderIds((current) => event.target.checked ? [...current, folder.id] : current.filter((id) => id !== folder.id))} className="focus-ring h-4 w-4 accent-primary" />{folder.name}</label>)}
        </div>}
        {failedCount > 0 && <div role="alert" className="mt-4 min-h-0 overflow-y-auto text-sm text-error"><p>{t("studio.collection.batchFailed", { count: failedCount, defaultValue: "{{count}} generation record(s) failed. Successful changes are saved; retry the remaining records." })}</p>
          {action === "purge" && targets.map(row => <div key={row.generation.id} className="mt-2 whitespace-pre-line break-words">
            {targets.length > 1 && <p className="truncate font-semibold">{row.generation.prompt || row.generation.id}</p>}
            {trashDeletionError(failures.get(row.generation.id), t)}
          </div>)}
        </div>}
        {busy && <p role="status" className="mt-4 text-sm text-muted">{t("studio.collection.batchSaving", { defaultValue: "Saving changes…" })}</p>}
        <div className="mt-5 flex shrink-0 justify-end gap-2">
          <IconButton
            className={buttonClass}
            disabled={busy}
            onClick={close}
            icon={X}
            label={t("favorites.cancel")}
          />
          <IconButton
            className={`${buttonClass} studio-control-primary`}
            disabled={
              busy || (action === "favorite" && (!folderIds.length || loadingFolders || folderError))
            }
            onClick={() => void confirm()}
            icon={failedCount ? RotateCcw : Check}
            label={
              failedCount
                ? t("studio.collection.retryFailed", { defaultValue: "Retry failed" })
                : t("studio.collection.confirmBatch", { defaultValue: "Confirm" })
            }
          />
        </div>
      </div>
    </div>}
  </>;
}
