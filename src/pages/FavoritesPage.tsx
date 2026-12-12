import { IconButton } from "../components/common/IconButton";
import { useCollectionPages } from "../features/collections/useCollectionPages";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  ChevronDown, Copy,
  Folder,
  Image as ImageIcon,
  MessageSquareText,
  Search,
  MoreHorizontal, Trash2, Check, RotateCcw,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  deletePromptFavorite,
  getFolders,
  getPromptFavorites,
  getPromptFolders,
} from "../lib/api";
import { buildEditSource, savePendingEditSources } from "../lib/editSources";
import { getPromptFolderDisplayName } from "../lib/promptFolders";
import { formatLocalDateTime } from "../lib/utils";
import { useUIStore, type PreviewSource } from "../lib/store";
import { useFolders } from "../hooks/useFolders";
import { useLayoutContext } from "../components/layout/AppLayout";
import type { Folder as FavoriteFolder, GenerationResult, MessageImage, PromptFavorite } from "../types";
import FavoriteFolderLinks from "../components/favorites/FavoriteFolderLinks";
import FolderSelector from "../components/favorites/FolderSelector";
import PromptFolderSelector from "../components/favorites/PromptFolderSelector";
import ConfirmDialog from "../components/common/ConfirmDialog";
import CollectionStatus from "../components/gallery/CollectionStatus";
import CollectionHeading from "../components/gallery/CollectionHeading";
import EmptyCollectionState from "../components/gallery/EmptyCollectionState";
import GenerationDetailPanel from "../components/gallery/GenerationDetailPanel";
import CollectionSelectionButton from "../components/gallery/CollectionSelectionButton";
import CollectionBatchActions from "../components/gallery/CollectionBatchActions";
import GenerationDeleteDialog from "../components/gallery/GenerationDeleteDialog";
import { useCollectionSelection } from "../components/gallery/useCollectionSelection";
import GenerationGrid from "../components/gallery/GenerationGrid";
import ViewModeToggle from "../components/gallery/ViewModeToggle";
import Lightbox from "../components/lightbox/Lightbox";
import { generationResultToLightboxImages } from "../lib/lightboxImages";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";
import { useStoredGalleryViewMode } from "../hooks/useStoredGalleryViewMode";
import { ROUTES } from "../app/routes/contracts";

type FavoriteKind = "images" | "prompts";

export default function FavoritesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setActiveConversationId } = useLayoutContext();
  const imageFolders = useFolders(getFolders);
  const promptFolders = useFolders(getPromptFolders);
  const [activeKind, setActiveKind] = useState<FavoriteKind>("images");

  const {
    results: imageResults, total: imageTotal, page: imagePage, pageSize: imagePageSize,
    loading: isLoadingImages, loadError: imageLoadError, loadPage, removeResult,
  } = useCollectionPages();
  const displayedResults = useMemo(() => imageResults.filter((row) => row.images.length > 0), [imageResults]);
  const selection = useCollectionSelection(displayedResults.map((row) => row.generation.id));
  const [selectionMode, setSelectionMode] = useState(false);
  const selecting = selectionMode || selection.selectedIds.size > 0;
  function clearSelection() {
    selection.clear();
    setSelectionMode(false);
  }
  const [deleteImageTarget, setDeleteImageTarget] = useState<string | null>(null);
  const [imageQuery, setImageQuery] = useState("");
  const [selectedImageFolderId, setSelectedImageFolderId] = useState("");
  const [isLoadingPrompts, setIsLoadingPrompts] = useState(true);
  const [promptLoadError, setPromptLoadError] = useState(false);
  const [imageViewMode, setImageViewMode] = useStoredGalleryViewMode(
    "astro-favorites-image-view-mode",
  );
  const [selectedImage, setSelectedImage] = useState<GenerationResult | null>(
    null,
  );
  const appliedImageSearch = useRef({ query: "", folderId: "" });
  const appliedPromptSearch = useRef({ query: "", folderId: "" });
  const promptFavoritesRequestIdRef = useRef(0);
  const {
    lightbox,
    openLightbox,
    closeLightbox,
    folderSelectorImageId,
    openFolderSelector,
    closeFolderSelector,
  } = useUIStore();

  const [promptFavorites, setPromptFavorites] = useState<PromptFavorite[]>([]);
  const [promptQuery, setPromptQuery] = useState("");
  const [selectedPromptFolderId, setSelectedPromptFolderId] = useState("");
  const [promptFolderSelectorFavoriteId, setPromptFolderSelectorFavoriteId] =
    useState<string | null>(null);
  const [promptCopyError, setPromptCopyError] = useState<string | null>(null);
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);
  const [deletePromptTarget, setDeletePromptTarget] = useState<string | null>(null);
  const [deletePromptBusy, setDeletePromptBusy] = useState(false);
  const [deletePromptError, setDeletePromptError] = useState<string | null>(null);
  const deletePromptBusyRef = useRef(false);

  const loadImageFavorites = useCallback(
    async (
      page: number,
      query?: string,
      folderId?: string,
      mode: "replace" | "append" = "replace",
    ) => {
      const search = { query: query ?? imageQuery, folderId: folderId ?? selectedImageFolderId };
      if (mode === "replace") appliedImageSearch.current = search;
      if (await loadPage({ kind: "favorites", ...search }, page, mode) && mode === "replace") setSelectedImage(null);
    },
    [loadPage, imageQuery, selectedImageFolderId],
  );

  const loadPromptFavorites = useCallback(
    async (query?: string, folderId?: string) => {
      const requestId = ++promptFavoritesRequestIdRef.current;
      setIsLoadingPrompts(true);
      setPromptLoadError(false);
      try {
        const search = { query: (query ?? promptQuery).trim(), folderId: folderId ?? selectedPromptFolderId };
        appliedPromptSearch.current = search;
        const favorites = await getPromptFavorites(search.query || undefined, search.folderId || undefined);
        if (requestId !== promptFavoritesRequestIdRef.current) return;
        setPromptFavorites(favorites);
      } catch {
        if (requestId === promptFavoritesRequestIdRef.current) setPromptLoadError(true);
      } finally {
        if (requestId === promptFavoritesRequestIdRef.current) setIsLoadingPrompts(false);
      }
    },
    [promptQuery, selectedPromptFolderId],
  );

  useEffect(() => {
    void loadImageFavorites(1);
    void loadPromptFavorites();
    return () => { promptFavoritesRequestIdRef.current++; };
  }, []);

  function handleSearch() {
    clearSelection();
    if (activeKind === "images") void loadImageFavorites(1);
    else void loadPromptFavorites();
  }

  function handleFolderFilterChange(folderId: string) {
    clearSelection();
    if (activeKind === "images") {
      setSelectedImageFolderId(folderId);
      setSelectedImage(null);
      void loadImageFavorites(1, imageQuery, folderId);
      return;
    }

    setSelectedPromptFolderId(folderId);
    void loadPromptFavorites(promptQuery, folderId);
  }

  function resetSearch() {
    clearSelection();
    if (activeKind === "images") {
      setImageQuery("");
      setSelectedImageFolderId("");
      void loadImageFavorites(1, "", "");
    } else {
      setPromptQuery("");
      setSelectedPromptFolderId("");
      void loadPromptFavorites("", "");
    }
  }

  function handleDeletedImage(id: string) {
    removeResult(id);
    selection.remove([id]);
    if (selectedImage?.generation.id === id) setSelectedImage(null);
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

  const handleEditLightboxImage = useCallback(
    (image: MessageImage) => {
      handleEditImage(image.path, image.imageId, image.generationId);
      closeLightbox();
    },
    [handleEditImage, closeLightbox],
  );

  async function handleDeletePromptFavorite() {
    if (!deletePromptTarget || deletePromptBusyRef.current) return;
    deletePromptBusyRef.current = true;
    setDeletePromptBusy(true);
    setDeletePromptError(null);
    try {
      await deletePromptFavorite(deletePromptTarget);
      setPromptFavorites((current) => current.filter((favorite) => favorite.id !== deletePromptTarget));
      setDeletePromptTarget(null);
    } catch {
      setDeletePromptError(t("studio.collection.actionError", { defaultValue: "The change could not be saved. Please try again." }));
    } finally {
      deletePromptBusyRef.current = false;
      setDeletePromptBusy(false);
    }
  }

  async function handleCopyPrompt(favorite: PromptFavorite) {
    setPromptCopyError(null);
    setCopiedPromptId(null);
    try { await navigator.clipboard.writeText(favorite.prompt); }
    catch { setPromptCopyError(t("studio.copyFailed", { defaultValue: "Could not copy. Try again." })); return; }
    setCopiedPromptId(favorite.id);
    window.setTimeout(() => {
      setCopiedPromptId((current) =>
        current === favorite.id ? null : current,
      );
    }, 1200);
  }

  function handleImageFolderSelectorClose() {
    closeFolderSelector();
    imageFolders.reload();
    const { query, folderId } = appliedImageSearch.current;
    void loadImageFavorites(1, query, folderId);
  }

  function handlePromptFolderSelectorClose() {
    setPromptFolderSelectorFavoriteId(null);
    promptFolders.reload();
    const { query, folderId } = appliedPromptSearch.current;
    void loadPromptFavorites(query, folderId);
  }

  const openResultLightbox = useCallback(
    (result: GenerationResult, index: number, source?: PreviewSource) => {
      openLightbox(generationResultToLightboxImages(result), index, source);
    },
    [openLightbox],
  );

  const activeFolderId =
    activeKind === "images" ? selectedImageFolderId : selectedPromptFolderId;
  const activeFolders = activeKind === "images" ? imageFolders : promptFolders;
  const loadError = activeKind === "images" ? imageLoadError : promptLoadError;
  const activeQuery = activeKind === "images" ? imageQuery : promptQuery;
  const appliedSearch = activeKind === "images" ? appliedImageSearch.current : appliedPromptSearch.current;
  function retryLoad() {
    if (activeFolders.error) activeFolders.reload();
    if (!loadError) return;
    const { query, folderId } = appliedSearch;
    if (activeKind === "images") void loadImageFavorites(1, query, folderId);
    else void loadPromptFavorites(query, folderId);
  }

  const filtered = Boolean(appliedSearch.query.trim() || appliedSearch.folderId);
  const hasMoreImages = imageResults.length < imageTotal;
  const loadMoreImagesRef = useInfiniteScroll({
    enabled: activeKind === "images" && !imageLoadError && !lightbox,
    hasMore: hasMoreImages,
    isLoading: isLoadingImages,
    onLoadMore: () => {
      void loadImageFavorites(
        Math.min(imagePage + 1, Math.floor(imageResults.length / imagePageSize) + 1),
        appliedImageSearch.current.query,
        appliedImageSearch.current.folderId,
        "append",
      );
    },
  });

  return (
    <div className="proof-page favorites-library flex h-full overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col">
        <form className="shrink-0" role="search" aria-label={t("favorites.title")}
          onSubmit={(event) => { event.preventDefault(); handleSearch(); }}>
          <CollectionHeading title={t("favorites.title")} navigation={
            <div className="proof-tabs proof-favorite-switch" role="group" aria-label={t("favorites.title")}>
              <IconButton showLabel
                type="button"
                aria-pressed={activeKind === "images"}
                className="focus-ring"
                onClick={() => {
                  setSelectedImage(null);
                  setActiveKind("images");
                }}
                icon={ImageIcon}
                label={`${t("favorites.imagesTab")} · ${imageTotal}`}
              />
              <IconButton showLabel
                type="button"
                aria-pressed={activeKind === "prompts"}
                className="focus-ring"
                onClick={() => {
                  setSelectedImage(null);
                  setActiveKind("prompts");
                }}
                icon={MessageSquareText}
                label={`${t("favorites.promptsTab")} · ${promptFavorites.length}`}
              />
            </div>
          } actions={activeKind === "images" && <>
            <CollectionSelectionButton
              active={selecting}
              disabled={!displayedResults.length && !selecting}
              onClick={() => selecting ? clearSelection() : setSelectionMode(true)}
            />
            <ViewModeToggle value={imageViewMode} onChange={setImageViewMode} />
          </>} />
          <div className="proof-tools flex flex-wrap items-center">
            <label className="proof-filter">
              <Folder size={15} />
              <select value={activeFolderId} disabled={activeFolders.error && !activeFolders.folders.length}
                onChange={(event) => handleFolderFilterChange(event.target.value)}
                className="select-control studio-input focus-ring" aria-label={t("favorites.folderFilter")}>
                <option value="">{t(activeKind === "images" ? "favorites.allFolders" : "favorites.allPromptFolders")}</option>
                {activeFolders.folders.map((folder) => <option key={folder.id} value={folder.id}>
                  {activeKind === "prompts" ? getPromptFolderDisplayName(folder) : folder.name}
                </option>)}
              </select><ChevronDown size={13} aria-hidden className="favorite-filter-chevron" />
            </label>
            <label className="proof-search">
              <Search size={15} />
              <input aria-label={t(activeKind === "images" ? "favorites.search" : "favorites.searchPrompts")}
                value={activeQuery} onChange={(event) => activeKind === "images" ? setImageQuery(event.target.value) : setPromptQuery(event.target.value)}
                placeholder={t(activeKind === "images" ? "favorites.search" : "favorites.searchPrompts")}
                onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); handleSearch(); } }}
                className="studio-input focus-ring" />
            </label>
            <button
              type="submit"
              aria-label={t(activeKind === "images" ? "favorites.search" : "favorites.searchPrompts")}
              title={t(activeKind === "images" ? "favorites.search" : "favorites.searchPrompts")}
              className="proof-submit studio-control focus-ring"
            >
              <Search size={15} />
            </button>
            {filtered && <IconButton
              type="button"
              className="proof-reset focus-ring"
              onClick={resetSearch}
              icon={RotateCcw}
              label={t("gallery.resetFilters")}
            />}
          </div>
        </form>

        {activeKind === "images" && <CollectionBatchActions selectionMode={selectionMode} rows={displayedResults} selectedIds={selection.selectedIds} onSelectLoaded={selection.selectLoaded} onClear={clearSelection} onSucceeded={(ids, kind) => {
          selection.remove(ids);
          if (kind === "delete") ids.forEach(handleDeletedImage);
          else imageFolders.reload();
        }} />}
        <div className="proof-scroll">
          {activeKind === "prompts" && promptCopyError && <p role="alert" className="mb-4 text-sm text-error">{promptCopyError}</p>}
          <CollectionStatus
            loading={activeKind === "images" ? isLoadingImages : isLoadingPrompts}
            error={loadError || activeFolders.error}
            errorTitle={activeFolders.error && !loadError ? t("studio.folder.loadFailed") : undefined}
            onRetry={retryLoad}
          />
          {activeKind === "images" ? (
            <>
              {displayedResults.length === 0 ? (!isLoadingImages && !imageLoadError && (
                <EmptyCollectionState
                  filtered={filtered}
                  title={t("favorites.noImages")}
                  subtitle={t("favorites.emptyHint")}
                />
              )) : (
                <GenerationGrid
                  results={displayedResults}
                  folderLinks={row => <FavoriteFolderLinks folders={imageFolders.folders} item={row.images} onChoose={handleFolderFilterChange} />}
                  inspectedId={selectedImage?.generation.id}
                  selectedIds={selection.selectedIds}
                  selectionMode={selecting}
                  onToggleSelection={selection.toggle}
                  viewMode={imageViewMode}
                  onSelect={setSelectedImage}
                  onPreview={openResultLightbox}
                />
              )}
              <div ref={loadMoreImagesRef} aria-hidden="true" className="h-1" />
            </>
          ) : (!isLoadingPrompts && !promptLoadError && (
            <PromptFavoritesList
              favorites={promptFavorites} folders={promptFolders.folders} onChooseFolder={handleFolderFilterChange}
              filtered={filtered}
              copiedPromptId={copiedPromptId}
              onCopy={(favorite) => void handleCopyPrompt(favorite)}
              onManageFolders={setPromptFolderSelectorFavoriteId}
              onDelete={(id) => { setDeletePromptError(null); setDeletePromptTarget(id); }}
            />
          ))}
        </div>
      </div>

      <AnimatePresence>
        {selectedImage && (
          <GenerationDetailPanel
            result={selectedImage}
            title={t("favorites.detail")}
            onClose={() => setSelectedImage(null)}
            onDelete={setDeleteImageTarget}
            onEditImage={handleEditImage}
            onPreview={(imageIndex, source) =>
              openResultLightbox(selectedImage, imageIndex, source)
            }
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
            onDelete={setDeleteImageTarget}
          />
        )}
      </AnimatePresence>

      {deleteImageTarget && <GenerationDeleteDialog generationId={deleteImageTarget} onClose={() => setDeleteImageTarget(null)} onDeleted={handleDeletedImage} />}
      {folderSelectorImageId && (
        <FolderSelector
          imageId={folderSelectorImageId}
          onClose={handleImageFolderSelectorClose}
        />
      )}

      <ConfirmDialog
        open={deletePromptTarget !== null}
        title={t("studio.collection.deletePrompt", { defaultValue: "Permanently remove this saved prompt?" })}
        confirmLabel={t("favorites.deletePrompt")}
        cancelLabel={t("projects.deleteCancel")}
        loading={deletePromptBusy}
        error={deletePromptError}
        onConfirm={() => void handleDeletePromptFavorite()}
        onCancel={() => { if (!deletePromptBusy) setDeletePromptTarget(null); }}
      />
      {promptFolderSelectorFavoriteId && (
        <PromptFolderSelector
          favoriteId={promptFolderSelectorFavoriteId}
          onClose={handlePromptFolderSelectorClose}
        />
      )}
    </div>
  );
}

interface PromptFavoritesListProps {
  favorites: PromptFavorite[];
  folders: FavoriteFolder[];
  onChooseFolder: (id: string) => void;
  filtered: boolean;
  copiedPromptId: string | null;
  onCopy: (favorite: PromptFavorite) => void;
  onManageFolders: (favoriteId: string) => void;
  onDelete: (favoriteId: string) => void;
}

function PromptFavoritesList({
  favorites, folders, onChooseFolder,
  filtered,
  copiedPromptId,
  onCopy,
  onManageFolders,
  onDelete,
}: PromptFavoritesListProps) {
  const { t } = useTranslation();

  if (favorites.length === 0) {
    return (
      <EmptyCollectionState
        icon={MessageSquareText}
        filtered={filtered}
        title={t("favorites.noPrompts")}
        subtitle={t("favorites.promptEmptyHint")}
      />
    );
  }

  return (
    <div className="prompt-ledger">
      {favorites.map((favorite) => (
        <PromptRecord key={favorite.id} favorite={favorite} folders={folders} onChooseFolder={onChooseFolder} copied={copiedPromptId === favorite.id}
          onCopy={onCopy} onDelete={onDelete} onManageFolders={onManageFolders} />
      ))}
    </div>
  );
}

function PromptRecord({ favorite, folders, onChooseFolder, copied, onCopy, onDelete, onManageFolders }:
  Pick<PromptFavoritesListProps, "folders" | "onChooseFolder" | "onCopy" | "onDelete" | "onManageFolders"> & { favorite: PromptFavorite; copied: boolean }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const summary = useRef<HTMLParagraphElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = summary.current;
    if (!node || expanded) return;
    const measure = () => setOverflowing(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [favorite.prompt, expanded]);
  return <article className="prompt-record">
    <div className="min-w-0">
      <p ref={summary} className="prompt-record-text" data-expanded={expanded}>{favorite.prompt}</p>
      {(expanded || overflowing) && <button type="button" className="focus-ring mt-1 text-sm underline" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}>{t(expanded ? "studio.collapsePrompt" : "studio.expandPrompt")}</button>}
      <FavoriteFolderLinks item={favorite.id} folders={folders} onChoose={onChooseFolder} />
    </div>
    <div className="prompt-record-tools">
      <time dateTime={favorite.updated_at} className="text-xs text-muted">{formatLocalDateTime(favorite.updated_at)}</time>
      <div className="flex items-center gap-1">
        <IconButton showLabel icon={copied ? Check : Copy} label={t(copied ? "favorites.copiedPrompt" : "favorites.copyPrompt")}
          onClick={() => onCopy(favorite)} />
        <div className="relative" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); }}
          onKeyDown={event => { if (event.key === "Escape") { setMenuOpen(false); trigger.current?.focus(); } }}>
          <button ref={trigger} type="button" className="studio-icon-button focus-ring" aria-label={t("library.more")}
            aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}><MoreHorizontal size={18} /></button>
          {menuOpen && <div className="prompt-overflow-menu">
            <IconButton showLabel icon={Folder} label={t("favorites.manageFolders")} onClick={() => { setMenuOpen(false); onManageFolders(favorite.id); }} />
            <IconButton showLabel icon={Trash2} label={t("favorites.deletePrompt")} onClick={() => { setMenuOpen(false); onDelete(favorite.id); }} />
          </div>}
        </div>
      </div>
    </div>
  </article>;
}
