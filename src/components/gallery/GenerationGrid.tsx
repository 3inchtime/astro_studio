import { Check, ChevronLeft, ChevronRight, FileImage, GripVertical, Info, RotateCcw } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useInterfacePreferences } from "../../hooks/useInterfacePreferences";
import GalleryProofCard from "./GalleryProofCard";
import GalleryStack from "./GalleryStack";
import { focusRecord, useGalleryGestures } from "./useGalleryGestures";
import { distributeMasonry } from "./masonryLayout";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/api";
import type { GalleryViewMode } from "../../lib/galleryViewMode";
import { capturePreviewSource, type PreviewSource } from "../../lib/store";
import { cn, formatLocalDateTime, parseTimestamp } from "../../lib/utils";
import type { GenerationResult } from "../../types";
import FavoriteButton from "../favorites/FavoriteButton";

interface GenerationGridProps {
  results: GenerationResult[];
  stacks?: Map<string, GenerationResult[]>;
  onExpand?: (id: string) => void;
  onMove?: (id: string, target: string) => void;
  onMarquee?: (ids: Set<string>) => void;
  filmstripEnd?: React.ReactNode;
  folderLinks?: (row: GenerationResult) => React.ReactNode;
  onRestore?: (id: string) => void;
  restoreBusy?: boolean;
  retentionDays?: number;
  inspectedId?: string;
  showTrashedRecords?: boolean;
  selectedIds?: Set<string>;
  selectionMode?: boolean;
  onToggleSelection?: (id: string) => void;
  viewMode?: GalleryViewMode;
  favoriteMode?: "manage" | "status" | "hidden";
  onSelect: (result: GenerationResult) => void;
  onPreview?: (
    result: GenerationResult,
    index: number,
    source?: PreviewSource,
  ) => void;
  onManageFolders?: (imageId: string) => void;
}

export default function GenerationGrid({
  results,
  stacks, onMove, onExpand, onMarquee, filmstripEnd, folderLinks,
  onRestore,
  restoreBusy,
  retentionDays,
  inspectedId,
  showTrashedRecords = false,
  selectedIds,
  selectionMode = false,
  onToggleSelection,
  viewMode = "masonry",
  favoriteMode = "status",
  onSelect,
  onPreview,
  onManageFolders,
}: GenerationGridProps) {
  const { t } = useTranslation();
  const { hoverPreview } = useInterfacePreferences();
  const gridId = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const filmstrip = viewMode === "filmstrip";
  const { handlers, marquee, dropTarget } = useGalleryGestures({
    filmstrip, selecting: selectionMode, selected: selectedIds, onSelect: onMarquee, onMove,
  });
  useLayoutEffect(() => {
    const element = gridRef.current;
    if (!element) return;
    const measure = () => setGridWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewMode]);
  const gap = 16;
  const minColumnWidth = 232;
  const columnCount = Math.max(1, Math.floor((gridWidth + gap) / (minColumnWidth + gap)));
  const columns = useMemo(
    () => distributeMasonry(results, columnCount, (gridWidth - (columnCount - 1) * gap) / columnCount),
    [results, columnCount, gridWidth],
  );
  function stackCard(id: string) {
    const rows = stacks?.get(id);
    if (!rows || !onExpand) return null;
    return <GalleryStack key={id} rows={rows} onExpand={() => {
      onExpand(id);
      if (gridRef.current) focusRecord(gridRef.current, id, "[data-image-action]");
    }} />;
  }

  function moveHandle(id: string) {
    if (!onMove) return null;
    return <button type="button" className="proof-move focus-ring" data-move-handle={id}
      title={t("collectionDesign.reorder")} aria-label={t("collectionDesign.reorder")}
      onKeyDown={event => {
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const target = results[results.findIndex(row => row.generation.id === id) + step];
        if (target) {
          onMove(id, target.generation.id);
          if (gridRef.current) focusRecord(gridRef.current, id, "[data-move-handle]");
        }
      }}><GripVertical size={16} aria-hidden /></button>;
  }

  const selectionRect = marquee && createPortal(<div aria-hidden className="proof-marquee" style={{
    left: marquee.left, top: marquee.top, width: marquee.width, height: marquee.height,
  }} />, document.body);

  function imageAction(result: GenerationResult) {
    const selecting = Boolean(selectionMode && onToggleSelection);
    const label = selecting
      ? t("studio.collection.selectRecord", { prompt: result.generation.prompt })
      : `${t("lightbox.preview")} ${result.generation.prompt}`;
    return {
      title: label,
      "aria-pressed": selecting ? selectedIds?.has(result.generation.id) ?? false : undefined,
      "aria-label": label,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        if (selecting) onToggleSelection?.(result.generation.id);
        else if (onPreview) {
          event.currentTarget.focus({ preventScroll: true });
          onPreview(result, 0, capturePreviewSource(event.currentTarget, result.images[0].id));
        }
        else onSelect(result);
      },
    };
  }

  const selectionControl = (result: GenerationResult, overlay = false) => onToggleSelection && (
    <label className={cn(
      "relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center transition-opacity",
      overlay && "absolute top-1 left-1 z-10",
      !selectionMode && !selectedIds?.has(result.generation.id) && "opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100",
    )}>
      <input type="checkbox" checked={selectedIds?.has(result.generation.id) ?? false}
        onChange={() => onToggleSelection(result.generation.id)}
        aria-label={t("studio.collection.selectRecord", { defaultValue: "Select generation: {{prompt}}", prompt: result.generation.prompt })}
        className="peer absolute inset-0 h-8 w-8 cursor-pointer opacity-0" />
      <span aria-hidden="true" className="pointer-events-none flex h-5 w-5 items-center justify-center rounded-md border border-control-border bg-surface text-on-signal shadow-sm peer-checked:border-accent peer-checked:bg-signal peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
        {selectedIds?.has(result.generation.id) && <Check size={13} strokeWidth={3} />}
      </span>
    </label>
  );

  function restoreControl(result: GenerationResult) {
    if (!onRestore) return null;
    const label = t(result.images.length ? "trash.restore" : "library.restoreRecord");
    return <button type="button" disabled={restoreBusy} onClick={() => onRestore(result.generation.id)}
      className="proof-restore focus-ring" title={label} aria-label={`${label} · ${result.generation.prompt}`}>
      <RotateCcw size={16} aria-hidden />{label}
    </button>;
  }

  function cleanupDate(deleted: string | null) {
    if (!deleted || !retentionDays) return <span aria-hidden />;
    const cleanup = parseTimestamp(deleted).getTime() + retentionDays * 86400000;
    if (!Number.isFinite(cleanup)) return <span aria-hidden />;
    const days = Math.max(0, Math.ceil((cleanup - Date.now()) / 86400000));
    return <span className="proof-cleanup text-xs text-muted">{t("library.cleanup", { date: new Date(cleanup).toLocaleDateString() })}
      {days <= 7 && <strong className="block">{t("library.daysLeft", { count: days })}</strong>}
    </span>;
  }

  if (viewMode === "list") {
    return (
      <div ref={gridRef} {...handlers} className="proof-list space-y-2">
        {selectionRect}
        {results.map((result) => {
          const stack = stackCard(result.generation.id);
          if (stack) return stack;
          const img = result.images[0];
          if (!img && showTrashedRecords) {
            return (
              <article key={result.generation.id} className="proof-list-row trash-list-row grid gap-3 p-2.5" data-inspected={inspectedId === result.generation.id || undefined}>
                <div className="proof-file-placeholder"><FileImage size={24} aria-hidden /></div>
                <div className="min-w-0">
                  <strong className="text-sm">{result.generation.prompt}</strong>
                  <div className="proof-record-meta">
                    <span>{result.generation.engine}</span><span>{t("library.recordOnly")}</span>
                    {result.generation.deleted_at && <span>{t("trash.deletedAt")} {formatLocalDateTime(result.generation.deleted_at)}</span>}
                  </div>
                </div>
                {cleanupDate(result.generation.deleted_at)}
                <div className={onRestore ? "trash-row-actions" : "flex shrink-0 items-start gap-1"}>
                  {restoreControl(result)}
                  <button
                    type="button"
                    className="focus-ring grid h-9 w-9 place-items-center rounded-md"
                    aria-label={`${t("gallery.detail")} ${result.generation.prompt}`}
                    title={t("gallery.detail")}
                    onClick={() => onSelect(result)}
                  >
                    <Info size={16} aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          }
          if (!img) return null;

          return (
            <article
              key={img.id}
              data-record-id={result.generation.id}
              data-drop-target={dropTarget === result.generation.id || undefined}
              data-inspected={inspectedId === result.generation.id || undefined}
              className={cn(
                showTrashedRecords && "trash-list-row",
                selectedIds?.has(result.generation.id) && "ring-2 ring-accent",
                "proof-list-row group grid grid-cols-[104px_minmax(0,1fr)_auto] gap-3 rounded-[8px] p-2.5 hover:studio-card-hover",
              )}
            >
              <div className="relative h-[104px]">
                <button
                  type="button"
                  data-image-action
                  {...imageAction(result)}
                  className="focus-ring block h-full w-full overflow-hidden rounded-[8px] bg-subtle text-left"
                >
                  <img
                    data-preview-image-id={img.id}
                    src={toAssetUrl(img.thumbnail_path || img.file_path)}
                    alt={result.generation.prompt}
                    className="h-full w-full object-contain"
                    draggable={false}
                    decoding="async"
                    loading="lazy"
                  />
                </button>
                {selectionControl(result, true)}
                {result.images.length > 1 && (
                  <div className="pointer-events-none absolute right-2 bottom-2 rounded-[6px] bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
                    {result.images.length}
                  </div>
                )}
              </div>

              <div className="min-w-0"><label
                htmlFor={`${gridId}-detail-${result.generation.id}`}
                className="block min-w-0 rounded-[8px] py-1 text-left"
              >
                <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground transition-colors group-hover:text-foreground">
                  {result.generation.prompt}
                </span>
                <span className={cn("proof-record-meta", !showTrashedRecords && "proof-record-columns")}>
                  <span>{result.generation.engine}</span>
                  <span>{img.width > 0 && img.height > 0 ? `${img.width} × ${img.height} px` : "—"}</span>
                  <span>{img.variant_number ? t("library.variant", { id: img.variant_number }) : ""}</span>
                  {showTrashedRecords && result.generation.deleted_at
                    ? <span>{t("trash.deletedAt")} {formatLocalDateTime(result.generation.deleted_at)}</span>
                    : <span>{formatLocalDateTime(result.generation.created_at)}</span>}
                </span>
              </label>{folderLinks?.(result)}</div>
              {showTrashedRecords && cleanupDate(result.generation.deleted_at)}

              <div className={onRestore ? "trash-row-actions" : "flex shrink-0 items-start gap-1"}>
                {restoreControl(result)}
                {moveHandle(result.generation.id)}

                {favoriteMode !== "hidden" && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-foreground"
                  >
                    <FavoriteButton
                      imageId={img.id}
                      size={14}
                      onClick={
                        favoriteMode === "manage"
                          ? () => onManageFolders?.(img.id)
                          : undefined
                      }
                    />
                  </div>
                )}
                <button
                  type="button"
                  id={`${gridId}-detail-${result.generation.id}`}
                  aria-current={inspectedId === result.generation.id || undefined}
                  aria-label={t("gallery.detail")}
                  title={t("gallery.detail")}
                  onClick={() => onSelect(result)}
                  className="focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-foreground"
                >
                  <Info size={14} />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  function renderCard(result: GenerationResult) {
    const id = result.generation.id;
    const stack = stackCard(id);
    if (stack) return stack;
    if (!result.images[0]) return null;
    return <GalleryProofCard key={id} row={result} folderLinks={folderLinks?.(result)} detailId={`${gridId}-detail-${id}`}
      inspected={inspectedId === id} selected={selectedIds?.has(id) ?? false} selecting={selectionMode}
      hoveredPreview={hoverPreview} onInspect={() => onSelect(result)} imageAction={imageAction(result)}
      selectionControl={selectionControl(result, true)} moveHandle={moveHandle(id)} favoriteMode={favoriteMode}
      onManageFolders={onManageFolders} dropTarget={dropTarget === id} />;
  }

  function scrollRecord(step: -1 | 1) {
    const grid = gridRef.current;
    if (!grid) return;
    const start = grid.getBoundingClientRect().left;
    const cards = Array.from(grid.querySelectorAll<HTMLElement>(":scope > article"));
    const next = step > 0 ? cards.find(card => card.getBoundingClientRect().left > start + 6)
      : cards.reverse().find(card => card.getBoundingClientRect().left < start - 6);
    if (next) grid.scrollBy({ left: next.getBoundingClientRect().left - start - grid.clientLeft, behavior: "instant" });
  }
  if (filmstrip) return (<>
    {results.length > 1 && <div className="mb-1 flex justify-end gap-1">
      <button type="button" className="studio-icon-button focus-ring" aria-label={t("studio.previousImage")} onClick={() => scrollRecord(-1)}><ChevronLeft size={18} /></button>
      <button type="button" className="studio-icon-button focus-ring" aria-label={t("studio.nextImage")} onClick={() => scrollRecord(1)}><ChevronRight size={18} /></button>
    </div>}
    <div ref={gridRef} {...handlers} className="proof-filmstrip">
      {results.map(renderCard)}
      {filmstripEnd}
      {selectionRect}
    </div></>
  );
  return (
    <div ref={gridRef} {...handlers} className="grid items-start gap-4" style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}>
      {columns.map((column, columnIndex) => (
        <div key={columnIndex} data-gallery-column={columnIndex} className="min-w-0 space-y-4">{column.map(renderCard)}</div>
      ))}
      {selectionRect}
    </div>
  );
}
