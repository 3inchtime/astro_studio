import { restoreDestination } from "../features/collections/restoreDestination";
import { Link } from "react-router-dom";
import { ROUTES } from "../app/routes/contracts";
import { trashDeletionError } from "../lib/trashDeletionError";
import { IconButton } from "../components/common/IconButton";
import { useCollectionPages } from "../features/collections/useCollectionPages";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Search, Trash2, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  getTrashSettings,
  permanentlyDeleteGeneration,
  restoreGeneration,
} from "../lib/api";
import type { GenerationResult } from "../types";
import ConfirmDialog from "../components/common/ConfirmDialog";
import CollectionSelectionButton from "../components/gallery/CollectionSelectionButton";
import CollectionBatchActions from "../components/gallery/CollectionBatchActions";
import { useCollectionSelection } from "../components/gallery/useCollectionSelection";
import CollectionStatus from "../components/gallery/CollectionStatus";
import CollectionHeading from "../components/gallery/CollectionHeading";
import EmptyCollectionState from "../components/gallery/EmptyCollectionState";
import GenerationDetailPanel from "../components/gallery/GenerationDetailPanel";
import GenerationGrid from "../components/gallery/GenerationGrid";
import PaginationControls from "../components/gallery/PaginationControls";
import { useLayoutContext } from "../components/layout/AppLayout";

export default function TrashPage() {
  const { t } = useTranslation();
  const { refreshConversations } = useLayoutContext();
  const { results, total, page, pageSize, loading, loadError, loadPage } = useCollectionPages();
  const selectable = results.filter(row => row.images.length > 0);
  const selection = useCollectionSelection(selectable.map(row => row.generation.id));
  const [selectionMode, setSelectionMode] = useState(false);
  function clearSelection() { selection.clear(); setSelectionMode(false); }
  const searchRef = useRef<HTMLInputElement>(null);
  const [restoredTo, setRestoredTo] = useState<string[]>([]);
  const [restoreFinished, setRestoreFinished] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<GenerationResult | null>(null);
  const [retentionDays, setRetentionDays] = useState(30);

  const appliedQueryRef = useRef("");
  const mutationBusyRef = useRef(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function loadTrash(p: number, q = query) {
    appliedQueryRef.current = q;
    if (await loadPage({ kind: "trash", query: q }, p)) setSelected(null);
  }

  useEffect(() => {
    void loadTrash(1);
    getTrashSettings()
      .then((settings) => setRetentionDays(settings.retention_days))
      .catch(() => {});
  }, []);

  function handleSearch() {
    clearSelection();
    void loadTrash(1, query);
  }

  async function handleRestore(id: string) {
    if (mutationBusyRef.current) return;
    mutationBusyRef.current = true;
    setBusy(true);
    setActionError(null);
    setRestoreFinished(false);
    setRestoredTo([]);
    try {
      const destination = await restoreGeneration(id);
      setRestoredTo([restoreDestination(destination, t)]);
      refreshConversations();
      await loadTrash(1, appliedQueryRef.current);
      setSelected(null);
      setRestoreFinished(true);
    } catch {
      setActionError(
        t("studio.collection.actionError", {
          defaultValue: "The change could not be saved. Please try again.",
        }),
      );
    } finally {
      mutationBusyRef.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (restoreFinished && !loading && !busy) {
      setRestoreFinished(false);
      searchRef.current?.focus();
    }
  }, [restoreFinished, loading, busy]);

  async function handlePermanentDelete() {
    if (!deleteTarget || mutationBusyRef.current) return;
    mutationBusyRef.current = true;
    setBusy(true);
    setActionError(null);
    try {
      await permanentlyDeleteGeneration(deleteTarget);
      refreshConversations();
      setDeleteTarget(null);
      await loadTrash(1, appliedQueryRef.current);
      setSelected(null);
    } catch (error) {
      setActionError(trashDeletionError(error, t));
    } finally {
      mutationBusyRef.current = false;
      setBusy(false);
    }
  }

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="proof-page trash-register flex h-full overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col">
        <CollectionHeading title={t("trash.title")} total={total} subtitle={
          <div className="proof-retention">
            <Trash2 size={15} aria-hidden="true" />
            <span>{t("trash.autoDeleteNotice", { days: retentionDays })}</span>
            <Link className="focus-ring underline" to={ROUTES.settings + "?tab=general#trash-retention"}>{t("trash.settingsHint")}</Link>
          </div>
        } actions={
          <CollectionSelectionButton active={selectionMode || selection.selectedIds.size > 0} disabled={!selectable.length && !selectionMode}
            onClick={() => selectionMode || selection.selectedIds.size > 0 ? clearSelection() : setSelectionMode(true)} />
        } />
        <form role="search" aria-label={t("trash.title")} className="proof-tools flex flex-wrap items-center"
          onSubmit={(event) => { event.preventDefault(); handleSearch(); }}>
          <label className="proof-search">
            <Search size={15} />
            <input ref={searchRef} aria-label={t("trash.search")} value={query} onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); handleSearch(); } }}
              placeholder={t("trash.search")} className="studio-input focus-ring" />
          </label>
          <button
            type="submit"
            aria-label={t("trash.search")}
            title={t("trash.search")}
            className="proof-submit studio-control focus-ring"
          >
            <Search size={15} />
          </button>
          {appliedQueryRef.current.trim() && <IconButton
            type="button"
            className="proof-reset focus-ring"
            onClick={() => {
              clearSelection();
              setQuery("");
              void loadTrash(1, "");
            }}
            icon={RotateCcw}
            label={t("gallery.resetFilters")}
          />}
        </form>
        <CollectionBatchActions scope="trash" rows={selectable} selectionMode={selectionMode || selection.selectedIds.size > 0} selectedIds={selection.selectedIds}
          onSelectLoaded={selection.selectLoaded} onClear={clearSelection} onRestored={setRestoredTo} onSucceeded={ids => {
            selection.remove(ids);
            if (ids.length) { refreshConversations(); void loadTrash(1, appliedQueryRef.current); }
          }} />
        <div className="proof-scroll">
          <CollectionStatus
            loading={loading}
            error={loadError}
            onRetry={handleSearch}
          />
          {restoredTo.length > 0 && <p role="status" className="mb-3 text-sm">{t("library.restoredTo", { destination: restoredTo.join(" · ") })}</p>}
          {actionError && !deleteTarget && (
            <p role="alert" className="mb-4 rounded-lg border border-error/20 bg-error/5 px-3 py-2 text-sm text-error">
              {actionError}
            </p>
          )}
          {results.length === 0 ? (
            !loading &&
            !loadError && (
              <EmptyCollectionState
                filtered={Boolean(appliedQueryRef.current.trim())}
                icon={Trash2}
                title={t("trash.emptyTitle")}
                subtitle={t("trash.emptyHint")}
              />
            )
          ) : (
            <GenerationGrid
              results={results}
              viewMode="list"
              onRestore={(id) => void handleRestore(id)}
              restoreBusy={busy}
              retentionDays={retentionDays}
              showTrashedRecords
              inspectedId={selected?.generation.id}
              favoriteMode="hidden"
              selectionMode={selectionMode || selection.selectedIds.size > 0} selectedIds={selection.selectedIds} onToggleSelection={selection.toggle}
              onSelect={setSelected}
            />
          )}

          <PaginationControls
            page={page}
            totalPages={totalPages}
            onPageChange={(p) => { clearSelection(); void loadTrash(p, appliedQueryRef.current); }}
          />
        </div>
      </div>

      <AnimatePresence>
        {selected && (
          <GenerationDetailPanel
            result={selected}
            title={t("trash.detail")}
            showSaveButton
            showManageFolders={false}
            onClose={() => setSelected(null)}
            onDelete={(id) => {
              setActionError(null);
              setDeleteTarget(id);
            }}
            busy={busy}
            onRestore={(id) => void handleRestore(id)}
            deleteLabel={t("trash.deleteNow")}
            restoreLabel={t("trash.restore")}
            deletedAtLabel={t("trash.deletedAt")}
          />
        )}
      </AnimatePresence>
      <ConfirmDialog
        open={deleteTarget !== null}
        title={t("studio.trash.confirmDelete", {
          defaultValue: "Permanently delete this generation and its images?",
        })}
        description={t("studio.trash.cannotUndo", {
          defaultValue:
            "These files will be removed from your device. This cannot be undone.",
        })}
        confirmLabel={t("trash.deleteNow")}
        cancelLabel={t("projects.deleteCancel")}
        loading={busy}
        error={actionError}
        onConfirm={() => void handlePermanentDelete()}
        onCancel={() => {
          if (!busy) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
