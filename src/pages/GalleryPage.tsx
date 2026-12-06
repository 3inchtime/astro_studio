import { useCollectionPages } from "../features/collections/useCollectionPages";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { buildEditSource, savePendingEditSources } from "../lib/editSources";
import { useUIStore, type PreviewSource } from "../lib/store";
import { useLayoutContext } from "../components/layout/AppLayout";
import type { GenerationResult, GenerationSearchFilters } from "../types";
import { useTranslation } from "react-i18next";
import FolderSelector from "../components/favorites/FolderSelector";
import CollectionStatus from "../components/gallery/CollectionStatus";
import EmptyCollectionState from "../components/gallery/EmptyCollectionState";
import GenerationDetailPanel from "../components/gallery/GenerationDetailPanel";
import CollectionSelectionButton from "../components/gallery/CollectionSelectionButton";
import CollectionBatchActions from "../components/gallery/CollectionBatchActions";
import GenerationDeleteDialog from "../components/gallery/GenerationDeleteDialog";
import { useCollectionSelection } from "../components/gallery/useCollectionSelection";
import GenerationGrid from "../components/gallery/GenerationGrid";
import GallerySearchBar from "../components/gallery/GallerySearchBar";
import ViewModeToggle from "../components/gallery/ViewModeToggle";
import Lightbox from "../components/lightbox/Lightbox";
import { generationResultToLightboxImages } from "../lib/lightboxImages";
import { createGallerySearchConfig } from "../lib/galleryFilterConfig";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";
import { useStoredGalleryViewMode } from "../hooks/useStoredGalleryViewMode";
import {
  compactFilters,
  isFilterActive,
  updateFilterValue,
} from "../lib/galleryFilters";
import { ROUTES } from "../app/routes/contracts";

export default function GalleryPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { setActiveConversationId } = useLayoutContext();
  const {
    lightbox,
    openLightbox,
    closeLightbox,
    folderSelectorImageId,
    openFolderSelector,
    closeFolderSelector,
  } = useUIStore();
  const { results, total, page, pageSize, loading: isLoading, loadError, loadPage, removeResult } = useCollectionPages();
  const displayedResults = useMemo(() => results.filter((row) => row.images.length > 0), [results]);
  const selection = useCollectionSelection(displayedResults.map((row) => row.generation.id));
  const [selectionMode, setSelectionMode] = useState(false);
  const selecting = selectionMode || selection.selectedIds.size > 0;
  function clearSelection() {
    selection.clear();
    setSelectionMode(false);
  }
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<GenerationSearchFilters>({});
  const [selected, setSelected] = useState<GenerationResult | null>(null);
  const appliedSearch = useRef<{ query: string; filters: GenerationSearchFilters }>({ query: "", filters: {} });
  const [viewMode, setViewMode] = useStoredGalleryViewMode(
    "astro-gallery-view-mode",
  );

  const hasActiveFilters = useMemo(
    () => isFilterActive(filters, query),
    [filters, query],
  );

  const handleFilterChange = useCallback(
    <K extends keyof GenerationSearchFilters>(
      key: K,
      value: GenerationSearchFilters[K],
    ) => {
      setFilters((current) => updateFilterValue(current, key, value));
    },
    [],
  );

  const searchConfig = useMemo(
    () =>
      createGallerySearchConfig(
        t,
        filters,
        handleFilterChange,
        i18n.resolvedLanguage ?? i18n.language,
      ),
    [filters, handleFilterChange, i18n.language, i18n.resolvedLanguage, t],
  );

  const performSearch = useCallback(
    async (
      pageToLoad: number,
      nextQuery: string,
      nextFilters: GenerationSearchFilters,
      mode: "replace" | "append" = "replace",
    ) => {
      if (mode === "replace") appliedSearch.current = { query: nextQuery, filters: nextFilters };
      const loaded = await loadPage({ kind: "gallery", query: nextQuery, filters: compactFilters(nextFilters) }, pageToLoad, mode);
      if (loaded && mode === "replace") setSelected(null);
    },
    [loadPage],
  );

  useEffect(() => {
    void performSearch(1, "", {});
  }, [performSearch]);

  async function handleSearch() {
    clearSelection();
    await performSearch(1, query, filters);
  }

  function handleDeleted(id: string) {
    removeResult(id);
    selection.remove([id]);
    if (selected?.generation.id === id) setSelected(null);
    if (lightbox?.images.some((image) => image.generationId === id)) {
      closeLightbox();
    }
  }

  const handleEditImage = useCallback(
    (imagePath: string, imageId: string, generationId: string) => {
      savePendingEditSources([
        buildEditSource(imagePath, imageId, generationId),
      ]);
      setActiveConversationId(null);
      navigate(ROUTES.generate);
    },
    [navigate, setActiveConversationId],
  );

  function resetFilters() {
    clearSelection();
    setQuery("");
    setFilters({});
    void performSearch(1, "", {});
  }

  const openResultLightbox = useCallback(
    (result: GenerationResult, index: number, source?: PreviewSource) => {
      openLightbox(generationResultToLightboxImages(result), index, source);
    },
    [openLightbox],
  );

  const handleEditLightboxImage = useCallback(
    (image: { path: string; imageId: string; generationId: string }) => {
      handleEditImage(image.path, image.imageId, image.generationId);
      closeLightbox();
    },
    [handleEditImage, closeLightbox],
  );

  const hasMore = results.length < total;
  const loadMoreRef = useInfiniteScroll({
    enabled: !loadError && !lightbox,
    hasMore,
    isLoading,
    onLoadMore: () => {
      void performSearch(Math.min(page + 1, Math.floor(results.length / pageSize) + 1), appliedSearch.current.query, appliedSearch.current.filters, "append");
    },
  });

  return (
    <div className="proof-page gallery-portfolio flex h-full overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col">
        <GallerySearchBar
          config={searchConfig}
          total={total}
          query={query}
          hasActiveFilters={hasActiveFilters || isFilterActive(appliedSearch.current.filters, appliedSearch.current.query)}
          onQueryChange={setQuery}
          onSearch={() => void handleSearch()}
          onReset={resetFilters}
          actions={<>
            <CollectionSelectionButton
              active={selecting}
              disabled={!displayedResults.length && !selecting}
              onClick={() => selecting ? clearSelection() : setSelectionMode(true)}
            />
            <ViewModeToggle value={viewMode} onChange={setViewMode} />
          </>}
        />

        <CollectionBatchActions selectionMode={selectionMode} rows={displayedResults} selectedIds={selection.selectedIds} onSelectLoaded={selection.selectLoaded} onClear={clearSelection} onSucceeded={(ids, kind) => {
          selection.remove(ids);
          if (kind === "delete") ids.forEach(handleDeleted);
        }} />
        <div className="proof-scroll">
          <CollectionStatus loading={isLoading} error={loadError} onRetry={() => void handleSearch()} />
          {displayedResults.length === 0 ? (!isLoading && !loadError && (
            <EmptyCollectionState
              filtered={isFilterActive(appliedSearch.current.filters, appliedSearch.current.query)}
              title={t("gallery.noImages")}
              subtitle={t("gallery.emptyHint")}
            />
          )) : (
            <GenerationGrid
              results={displayedResults}
              inspectedId={selected?.generation.id}
              selectedIds={selection.selectedIds}
              selectionMode={selecting}
              onToggleSelection={selection.toggle}
              viewMode={viewMode}
              favoriteMode="manage"
              onSelect={setSelected}
              onPreview={openResultLightbox}
              onManageFolders={openFolderSelector}
            />
          )}
          <div ref={loadMoreRef} aria-hidden="true" className="h-1" />
        </div>
      </div>

      <AnimatePresence>
        {selected && (
          <GenerationDetailPanel
            result={selected}
            title={t("gallery.detail")}
            showSaveButton
            onClose={() => setSelected(null)}
            onDelete={setDeleteTarget}
            onEditImage={handleEditImage}
            onPreview={(imageIndex, source) => openResultLightbox(selected, imageIndex, source)}
            onManageFolders={openFolderSelector}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {lightbox && (
          <Lightbox
            source={lightbox.source}
            images={lightbox.images}
            initialIndex={lightbox.index}
            onClose={closeLightbox}
            onEditImage={handleEditLightboxImage}
            onDelete={setDeleteTarget}
          />
        )}
      </AnimatePresence>

      {deleteTarget && <GenerationDeleteDialog generationId={deleteTarget} onClose={() => setDeleteTarget(null)} onDeleted={handleDeleted} />}
      {folderSelectorImageId && (
        <FolderSelector
          imageId={folderSelectorImageId}
          onClose={closeFolderSelector}
        />
      )}
    </div>
  );
}
