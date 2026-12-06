import { Check, FileImage, Info, RotateCcw } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { distributeMasonry } from "./masonryLayout";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/api";
import type { GalleryViewMode } from "../../lib/galleryViewMode";
import { capturePreviewSource, type PreviewSource } from "../../lib/store";
import { cn, formatLocalDateTime } from "../../lib/utils";
import type { GenerationResult } from "../../types";
import FavoriteButton from "../favorites/FavoriteButton";

interface GenerationGridProps {
  results: GenerationResult[];
  onRestore?: (id: string) => void;
  restoreBusy?: boolean;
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
  onRestore,
  restoreBusy,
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
  const gridId = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(0);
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
        else if (onPreview) onPreview(result, 0, capturePreviewSource(event.currentTarget, result.images[0].id));
        else onSelect(result);
      },
    };
  }

  const selectionControl = (result: GenerationResult, overlay = false) => onToggleSelection && (
    <label className={cn(
      "relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center transition-opacity",
      overlay && "absolute bottom-2 left-2",
      !selectionMode && !selectedIds?.has(result.generation.id) && "opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100",
    )}>
      <input type="checkbox" checked={selectedIds?.has(result.generation.id) ?? false}
        onChange={() => onToggleSelection(result.generation.id)}
        aria-label={t("studio.collection.selectRecord", { defaultValue: "Select generation: {{prompt}}", prompt: result.generation.prompt })}
        className="peer absolute inset-0 h-8 w-8 cursor-pointer opacity-0" />
      <span aria-hidden="true" className="pointer-events-none flex h-5 w-5 items-center justify-center rounded-md border border-control-border bg-surface text-primary-foreground shadow-sm peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
        {selectedIds?.has(result.generation.id) && <Check size={13} strokeWidth={3} />}
      </span>
    </label>
  );

  const restoreControl = (result: GenerationResult) => onRestore && (
    <button type="button" disabled={restoreBusy} onClick={() => onRestore(result.generation.id)}
      className="proof-restore focus-ring" title={t("trash.restore")} aria-label={`${t("trash.restore")} · ${result.generation.prompt}`}>
      <RotateCcw size={18} aria-hidden="true" />
    </button>
  );

  if (viewMode === "list") {
    return (
      <div className="proof-list space-y-2">
        {results.map((result) => {
          const img = result.images[0];
          if (!img && showTrashedRecords) {
            return (
              <article key={result.generation.id} className="proof-list-row proof-file-row" data-inspected={inspectedId === result.generation.id || undefined}>
                <div className="proof-file-content relative">
                  <FileImage size={24} aria-hidden="true" />
                  <span>
                    <strong>{result.generation.prompt}</strong>
                    <span className="proof-record-meta">{result.generation.engine}</span>
                  </span>
                  <button
                    type="button"
                    className="focus-ring grid h-9 w-9 place-items-center rounded-md after:absolute after:inset-0"
                    aria-label={`${t("gallery.detail")} ${result.generation.prompt}`}
                    title={t("gallery.detail")}
                    onClick={() => onSelect(result)}
                  >
                    <Info size={16} aria-hidden="true" />
                  </button>
                </div>
                {restoreControl(result)}
              </article>
            );
          }
          if (!img) return null;

          return (
            <article
              key={img.id}
              data-inspected={inspectedId === result.generation.id || undefined}
              className={cn(
                selectedIds?.has(result.generation.id) && "ring-2 ring-primary",
                "proof-list-row group grid grid-cols-[104px_minmax(0,1fr)_auto] gap-3 rounded-[8px] p-2.5 hover:studio-card-hover",
              )}
            >
              <div className="relative h-[104px]">
                <button
                  type="button"
                  {...imageAction(result)}
                  className="focus-ring block h-full w-full overflow-hidden rounded-[8px] bg-subtle text-left"
                >
                  <img
                    data-preview-image-id={img.id}
                    src={toAssetUrl(img.thumbnail_path || img.file_path)}
                    alt={result.generation.prompt}
                    className="h-full w-full object-cover"
                    decoding="async"
                    loading="lazy"
                  />
                </button>
                {result.images.length > 1 && (
                  <div className="pointer-events-none absolute left-2 top-2 rounded-[6px] bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
                    {result.images.length}
                  </div>
                )}
              </div>

              <label
                htmlFor={`${gridId}-detail-${result.generation.id}`}
                className="min-w-0 rounded-[8px] py-1 text-left"
              >
                <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground transition-colors group-hover:text-foreground">
                  {result.generation.prompt}
                </span>
                <span className="proof-record-meta">
                  <span>{result.generation.engine}</span>
                  <span>{result.generation.size}</span>
                  <span>
                    {showTrashedRecords && result.generation.deleted_at
                      ? `${t("trash.deletedAt")} ${formatLocalDateTime(result.generation.deleted_at)}`
                      : formatLocalDateTime(result.generation.created_at)}
                  </span>
                </span>
              </label>

              <div className="flex shrink-0 items-start gap-1">
                {restoreControl(result)}
                {selectionControl(result)}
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

  return (
    <div ref={gridRef} className="grid items-start gap-4" style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}>
      {columns.map((column, columnIndex) => (
        <div key={columnIndex} data-gallery-column={columnIndex} className="min-w-0 space-y-4">
          {column.map((result) => {
            const img = result.images[0];
            if (!img) return null;
            const aspectRatio =
              img.width > 0 && img.height > 0
                ? `${img.width} / ${img.height}`
                : "1 / 1";

            return (
              <article
                key={img.id}
                data-inspected={inspectedId === result.generation.id || undefined}
                className={cn(
                  selectedIds?.has(result.generation.id) && "ring-2 ring-primary",
                  "proof-print group",
                )}
              >
                <div className="relative overflow-hidden">
                  <button
                    type="button"
                    {...imageAction(result)}
                    className="proof-image focus-ring block h-full w-full cursor-pointer overflow-hidden text-left"
                    style={{ aspectRatio }}
                  >
                    <img
                      data-preview-image-id={img.id}
                      src={toAssetUrl(img.thumbnail_path || img.file_path)}
                      alt={result.generation.prompt}
                      className="h-full w-full object-cover"
                      decoding="async"
                      loading="lazy"
                    />
                  </button>
                  {result.images.length > 1 && (
                    <div className="pointer-events-none absolute left-2 top-2 rounded-[6px] bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
                      {result.images.length}
                    </div>
                  )}
                  {selectionControl(result, true)}
                  <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                    {favoriteMode !== "hidden" && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={cn(
                          "focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/75 hover:text-white",
                          favoriteMode === "manage"
                            ? "opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                            : "",
                        )}
                      >
                        <FavoriteButton
                          imageId={img.id}
                          size={14}
                          className="text-white hover:bg-transparent hover:text-white"
                          onClick={favoriteMode === "manage" ? () => onManageFolders?.(img.id) : undefined}
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      id={`${gridId}-detail-${result.generation.id}`}
                      aria-current={inspectedId === result.generation.id || undefined}
                      aria-label={t("gallery.detail")}
                      title={t("gallery.detail")}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(result);
                      }}
                      className="focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/75 hover:text-white"
                    >
                      <Info size={14} />
                    </button>
                  </div>
                </div>
                <label htmlFor={`${gridId}-detail-${result.generation.id}`} className="proof-print-caption">
                  <span className="block truncate text-sm font-medium">{result.generation.prompt}</span>
                  <span className="proof-print-meta">
                    <span className="truncate">{result.generation.engine}</span>
                    <span>
                      {img.width > 0 && img.height > 0
                        ? `${img.width} × ${img.height}`
                        : result.generation.size}
                    </span>
                  </span>
                </label>
              </article>
            );
          })}
        </div>
      ))}
    </div>
  );
}
