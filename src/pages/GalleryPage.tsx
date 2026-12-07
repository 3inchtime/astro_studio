import { useCollectionPages } from "../features/collections/useCollectionPages";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Layers, ScanLine } from "lucide-react";
import { IconButton } from "../components/common/IconButton";
import { useGalleryArrangement } from "../components/gallery/useGalleryArrangement";
import { focusRecord } from "../components/gallery/useGalleryGestures";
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
  const arrangement = useGalleryArrangement(displayedResults);
  const { reset: resetArrangement } = arrangement;
  const selectable = useMemo(() => arrangement.visible.filter(row => !arrangement.stacks.has(row.generation.id)), [arrangement.visible, arrangement.stacks]);
  const selection = useCollectionSelection(selectable.map(row => row.generation.id));
  const [compareSelection, setCompareSelection] = useState(false);
  const scrollArea = useRef<HTMLDivElement>(null);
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
      if (loaded && mode === "replace") { setSelected(null); resetArrangement(); }
    },
    [loadPage, resetArrangement],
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
      setCompareSelection(false);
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
    rootMargin: viewMode === "filmstrip" ? "0px 240px" : "240px 0px",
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
              disabled={!selectable.length && !selecting}
              onClick={() => selecting ? clearSelection() : setSelectionMode(true)}
            />
            <ViewModeToggle filmstrip value={viewMode} onChange={setViewMode} />
          </>}
        />

        <CollectionBatchActions selectionMode={selectionMode} rows={selectable} selectedIds={selection.selectedIds} onSelectLoaded={selection.selectLoaded} onClear={clearSelection} onSucceeded={(ids, kind) => {
          selection.remove(ids);
          if (kind === "delete") ids.forEach(handleDeleted);
        }}>
          {selection.selectedIds.size >= 2 && <IconButton icon={Layers} className="studio-control" label={t("collectionDesign.group")}
            onClick={() => {
              const id = arrangement.group(selection.selectedIds);
              clearSelection();
              if (id && scrollArea.current) focusRecord(scrollArea.current, id, "button");
            }} />}
          {selection.selectedIds.size === 2 && <IconButton icon={ScanLine} className="studio-control" label={t("collectionDesign.compareCovers")}
            onClick={() => {
              const images = selectable.filter(row => selection.selectedIds.has(row.generation.id)).map(row => generationResultToLightboxImages(row)[0]);
              setCompareSelection(true);
              openLightbox(images, 0);
            }} />}
        </CollectionBatchActions>
        <div ref={scrollArea} className="proof-scroll">
          <CollectionStatus loading={isLoading} error={loadError} onRetry={() => void handleSearch()} />
          {displayedResults.length === 0 ? (!isLoading && !loadError && (
            <EmptyCollectionState
              filtered={isFilterActive(appliedSearch.current.filters, appliedSearch.current.query)}
              title={t("gallery.noImages")}
              subtitle={t("gallery.emptyHint")}
            />
          )) : (
            <GenerationGrid
              results={arrangement.visible}
              stacks={arrangement.stacks}
              onExpand={arrangement.expand}
              onMarquee={selection.replace}
              onMove={arrangement.move}
              filmstripEnd={<div ref={loadMoreRef} aria-hidden className="h-px w-px shrink-0" />}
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
          {(viewMode !== "filmstrip" || !displayedResults.length) && <div ref={loadMoreRef} aria-hidden="true" className="h-1" />}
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
            initialComparison={compareSelection}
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
