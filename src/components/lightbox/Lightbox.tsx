import { IconButton } from "../common/IconButton";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Columns2,
  ScanLine,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Copy,
  Download,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  toAssetUrl,
  copyImageToClipboard,
  saveImageToFile,
} from "../../lib/api";
import { useTranslation } from "react-i18next";
import FavoriteButton from "../favorites/FavoriteButton";
import FolderSelector from "../favorites/FolderSelector";
import type { PreviewSource } from "../../lib/store";
import type { MessageImage } from "../../types";
import "./lightbox.css";
import ComparisonDivider from "./ComparisonDivider";
import { useInterfacePreferences } from "../../hooks/useInterfacePreferences";

interface LightboxProps {
  images: MessageImage[];
  source?: PreviewSource;
  initialIndex: number;
  initialComparison?: boolean;
  onClose: () => void;
  onEditImage?: (image: MessageImage) => void;
  onDelete?: (generationId: string) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3.0;

export default function Lightbox({
  images,
  source,
  initialIndex,
  initialComparison = false,
  onClose,
  onEditImage,
  onDelete,
}: LightboxProps) {
  const { t } = useTranslation();
  const startsComparing = initialComparison && images.length > 1;
  const [selectedIndex, setIndex] = useState(startsComparing ? (initialIndex + 1) % images.length : initialIndex);
  const index = Math.max(0, Math.min(selectedIndex, images.length - 1));
  const { reduceMotion: reducedMotion } = useInterfacePreferences();
  const [overlay, setOverlay] = useState(true);
  const [divider, setDivider] = useState(50);
  const [pinnedImageId, setPinnedImageId] = useState<string | null>(startsComparing ? images[initialIndex]?.imageId ?? null : null);
  const [readyPath, setReadyPath] = useState<string | null>(null);
  const [viewport, setViewport] = useState<DOMRect | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const dialogRef = useDialogFocus({ open: images.length > 0, onClose });
  const [manualZoom, setManualZoom] = useState(1);
  const [showOriginal, setShowOriginal] = useState(false);
  const [pixelScale, setPixelScale] = useState(1);
  const zoom = showOriginal ? pixelScale : manualZoom;
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [showFolderSelector, setShowFolderSelector] = useState(false);
  const lastPoint = useRef({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const imageElement = useRef<HTMLImageElement>(null);
  const currentImage = images[index];
  const currentPath = currentImage?.path;
  const pinnedIndex = pinnedImageId ? images.findIndex((image) => image.imageId === pinnedImageId) : -1;
  const pinned = pinnedIndex >= 0 && pinnedIndex !== index ? images[pinnedIndex] : undefined;
  const stripStart = Math.max(0, Math.min(index - 4, images.length - 9));
  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;
  const imageEpoch = useRef(0);
  const transitionEase: [number, number, number, number] = [0.22, 1, 0.36, 1];

  useLayoutEffect(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) setViewport(rect);
  }, [currentPath]);

  const sourceRect =
    source?.imageId === currentImage?.imageId ? source?.rect : undefined;
  const fittedScale =
    sourceRect && viewport
      ? Math.min(
          viewport.width / sourceRect.width,
          viewport.height / sourceRect.height,
        )
      : 1;
  const sourceTransform =
    sourceRect && viewport && !reducedMotion && !pinned
      ? {
          opacity: 1,
          x:
            sourceRect.left +
            sourceRect.width / 2 -
            viewport.left -
            viewport.width / 2,
          y:
            sourceRect.top +
            sourceRect.height / 2 -
            viewport.top -
            viewport.height / 2,
          scale: 1 / fittedScale,
        }
      : { opacity: 0, x: 0, y: 0, scale: 1 };
  const sourceStillPresent =
    source &&
    [...document.querySelectorAll("[data-preview-image-id]")].some(
      (node) => node.getAttribute("data-preview-image-id") === source.imageId,
    );

  useEffect(() => {
    setCopied(false);
    setActionError(null);
    return () => {
      imageEpoch.current += 1;
    };
  }, [currentPath, t]);

  useLayoutEffect(() => {
    const image = imageElement.current;
    if (!image) return;
    function measure() {
      if (image?.clientWidth && image.clientHeight && image.naturalWidth) {
        setPixelScale(Math.max(image.naturalWidth / image.clientWidth, image.naturalHeight / image.clientHeight));
      }
    }
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(image);
    return () => observer?.disconnect();
  }, [readyPath, currentPath, pinned, overlay, viewport]);

  const adjustZoom = useCallback((delta: number) => {
    setShowOriginal(false);
    setManualZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + delta)));
  }, [zoom]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    adjustZoom(-e.deltaY * 0.001);
  }, [adjustZoom]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (zoom > 1) {
        setIsPanning(true);
        lastPoint.current = { x: e.clientX, y: e.clientY };
      }
    },
    [zoom],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isPanning) return;
      const dx = e.clientX - lastPoint.current.x;
      const dy = e.clientY - lastPoint.current.y;
      lastPoint.current = { x: e.clientX, y: e.clientY };
      setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
    },
    [isPanning],
  );

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
  }, []);

  const resetView = useCallback(() => {
    setShowOriginal(false);
    setManualZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const selectImage = useCallback((next: number) => {
    if (!images[next]) return;
    if (pinnedImageId && images[next].imageId === pinnedImageId && currentImage) setPinnedImageId(currentImage.imageId);
    setIndex(next);
    resetView();
  }, [currentImage, images, pinnedImageId, resetView]);

  const goPrev = useCallback(() => {
    selectImage(index > 0 ? index - 1 : images.length - 1);
  }, [index, images.length, selectImage]);

  const goNext = useCallback(() => {
    selectImage(index < images.length - 1 ? index + 1 : 0);
  }, [index, images.length, selectImage]);

  const toggleComparison = () => {
    if (pinned) {
      setPinnedImageId(null);
    } else if (currentImage && images.length > 1) {
      setDivider(50);
      setPinnedImageId(currentImage.imageId);
      setIndex((index + 1) % images.length);
    }
    resetView();
  };

  const toggleZoom = useCallback(() => {
    if (showOriginal || manualZoom !== 1) resetView();
    else setShowOriginal(true);
  }, [manualZoom, showOriginal, resetView]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (
        showFolderSelector ||
        (e.target instanceof HTMLElement &&
          e.target.closest('[role="dialog"]') !== dialogRef.current) ||
        e.defaultPrevented ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select"))
      )
        return;
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      switch (e.key) {
        case "ArrowLeft": goPrev(); break;
        case "ArrowRight": goNext(); break;
        case "Home": selectImage(0); break;
        case "End": selectImage(images.length - 1); break;
        default: return;
      }
      e.preventDefault();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [showFolderSelector, goPrev, goNext, selectImage, images.length, dialogRef]);

  const handleCopy = useCallback(async () => {
    if (!currentPath) return;
    const operationEpoch = imageEpoch.current;
    try {
      setActionError(null);
      await copyImageToClipboard(currentPath);
      if (operationEpoch !== imageEpoch.current) return;
      setCopied(true);
    } catch {
      if (operationEpoch !== imageEpoch.current) return;
      setCopied(false);
      setActionError(
        t("studio.copyFailed", { defaultValue: "Could not copy. Try again." }),
      );
    }
  }, [currentPath, t]);

  const handleDownload = useCallback(async () => {
    if (!currentPath) return;
    const operationEpoch = imageEpoch.current;
    try {
      setActionError(null);
      await saveImageToFile(currentPath);
    } catch {
      if (operationEpoch !== imageEpoch.current) return;
      setActionError(
        t("studio.saveImageFailed", {
          defaultValue: "Could not save image. Try again.",
        }),
      );
    }
  }, [currentPath, t]);

  const handleDelete = useCallback(() => {
    if (currentImage?.generationId && onDelete) {
      onDelete(currentImage.generationId);
    }
  }, [currentImage, onDelete]);

  if (!currentImage || !currentPath) return null;

  return (
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t("lightbox.preview")}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.16, ease: transitionEase }}
      className="proof-viewer fixed inset-0 z-50 max-h-none outline-none"
      data-filmstrip={images.length > 1 || undefined}
      style={{ maxHeight: "none" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -12 }}
        transition={{ duration: reducedMotion ? 0 : 0.16, ease: transitionEase }}
        className="proof-viewer-header"
      >
        <span className="mr-auto inline-flex min-w-0 items-center gap-2 font-semibold"><ImageIcon size={16} className="shrink-0" aria-hidden />
          <span className="truncate">{currentImage.title?.trim() || currentPath.split(/[\\/]/).pop()}</span></span>
        {currentImage.model && <span className="text-sm text-muted">{currentImage.model}</span>}
        {currentImage.variantNumber && <span className="whitespace-nowrap text-sm text-muted">{t("library.variant", { id: currentImage.variantNumber })}</span>}
        {images.length > 1 && <span className="proof-index">{index + 1} / {images.length}</span>}
      {/* Navigation arrows */}
      {images.length > 1 && (
        <>
          <motion.button
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: reducedMotion ? 0 : 0.16, ease: transitionEase }}
            onClick={goPrev}
            aria-label={t("studio.previousImage", {
              defaultValue: "Previous image",
            })}
            title={t("studio.previousImage", {
              defaultValue: "Previous image",
            })}
            className="proof-tool"
          >
            <ChevronLeft size={20} />
          </motion.button>
          <motion.button
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ duration: reducedMotion ? 0 : 0.16, ease: transitionEase }}
            onClick={goNext}
            aria-label={t("studio.nextImage", { defaultValue: "Next image" })}
            title={t("studio.nextImage", { defaultValue: "Next image" })}
            className="proof-tool"
          >
            <ChevronRight size={20} />
          </motion.button>
        </>
      )}

        {images.length > 1 && <IconButton
          type="button"
          className="proof-compare-toggle"
          onClick={toggleComparison}
          aria-pressed={!!pinned}
          icon={Columns2}
          label={t("studio.compareImages")}
        />}
        {pinned && <IconButton className="proof-compare-toggle" onClick={() => setOverlay(value => !value)}
          icon={overlay ? Columns2 : ScanLine} label={t(overlay ? "collectionDesign.sideBySide" : "collectionDesign.overlay")} />}
        <button
          type="button"
          onClick={onClose}
          aria-label={t("update.close")}
          title={t("update.close")}
          className="proof-close"
        >
          <X size={18} />
        </button>
      </motion.div>

      {/* Both panes share magnification and pan for detail comparison. */}
      <div className={`proof-panes ${pinned ? "is-comparing" : ""} ${pinned && overlay ? "is-overlay" : ""}`}>
      {pinned && <div className="proof-pinned">
        <img key={pinned.path} src={toAssetUrl(pinned.path)} alt={t("lightbox.preview") + " " + (pinnedIndex + 1)}
          draggable={false} onDoubleClick={toggleZoom}
          onWheel={handleWheel} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}
          style={{ transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)` }}
          onError={event => {
            if (pinned.thumbnailPath && event.currentTarget.getAttribute("src") !== toAssetUrl(pinned.thumbnailPath)) {
              event.currentTarget.src = toAssetUrl(pinned.thumbnailPath);
            }
          }} />
        <span className="proof-pane-index">{pinnedIndex + 1}</span>
      </div>}
      <div
        ref={containerRef}
        data-testid="image-preview-viewport"
        className="proof-viewport relative flex flex-1 items-center justify-center overflow-hidden px-5 pb-2"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={onClose}
        style={{
          clipPath: pinned && overlay ? `inset(0 0 0 ${divider}%)` : undefined,
          cursor: zoom > 1 ? (isPanning ? "grabbing" : "grab") : "default",
        }}
      >
        <AnimatePresence propagate>
          {(!sourceRect || viewport) && (
            <motion.div
              key={currentPath}
              initial={sourceTransform}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{ ...(sourceStillPresent ? sourceTransform : { opacity: 0 }), transition: { duration: reducedMotion ? 0 : 0.16, ease: transitionEase } }}
              transition={{ duration: reducedMotion ? 0 : 0.26, ease: transitionEase }}
              className="absolute inset-0 flex items-center justify-center"
            >
              {readyPath !== currentPath && currentImage.thumbnailPath && (
                <img
                  data-testid="preview-thumbnail"
                  aria-hidden="true"
                  src={toAssetUrl(currentImage.thumbnailPath)}
                  alt=""
                  className="proof-current-image absolute max-h-full max-w-full object-contain"
                  onClick={(event) => event.stopPropagation()}
                  onDoubleClick={toggleZoom}
                  style={{
                    transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
                  }}
                />
              )}
              <img
                ref={imageElement}
                src={toAssetUrl(currentPath)}
                alt={t("lightbox.preview")}
                className="proof-current-image max-h-full max-w-full origin-center object-contain select-none will-change-transform"
                style={{
                  opacity:
                    readyPath === currentPath || !currentImage.thumbnailPath
                      ? 1
                      : 0,
                  transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
                }}
                onLoad={() => {
                  if (currentPathRef.current === currentPath)
                    setReadyPath(currentPath);
                }}
                onError={() => {
                  if (currentPathRef.current === currentPath)
                    setActionError(
                      t("studio.collection.previewLoadFailed", {
                        defaultValue:
                          "Could not load the full image. The thumbnail is still available.",
                      }),
                    );
                }}
                onDoubleClick={toggleZoom}
                onClick={(e) => e.stopPropagation()}
                draggable={false}
              />
            </motion.div>
          )}
        </AnimatePresence>
        {pinned && <span className="proof-pane-index">{index + 1}</span>}
      </div>
      {pinned && overlay && <ComparisonDivider value={divider} onChange={setDivider} />}
      </div>

      {actionError && (
        <p role="alert" className="proof-feedback is-error">
          {actionError}
        </p>
      )}
      {copied && !actionError && (
        <p role="status" className="proof-feedback">
          {t("studio.copied", { defaultValue: "Copied" })}
        </p>
      )}
      {images.length > 1 && <div className="proof-strip" role="group" aria-label={t("lightbox.preview")}>
        {images.slice(stripStart, stripStart + 9).map((image, offset) => {
          const position = stripStart + offset;
          return <div className="proof-strip-item" key={image.imageId || image.path}>
            <button
              type="button"
              onClick={() => selectImage(position)}
              aria-pressed={position === index}
              aria-label={t("studio.openImage", { number: position + 1 })}
              title={t("studio.openImage", { number: position + 1 })}
              data-pinned={pinned?.imageId === image.imageId || undefined}
            >
              <img src={toAssetUrl(image.thumbnailPath || image.path)} alt="" loading="lazy" />
            </button>
            <span aria-hidden="true">{position + 1}</span>
          </div>;
        })}
      </div>}
      {/* Toolbar */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 14 }}
        transition={{ duration: reducedMotion ? 0 : 0.18, ease: transitionEase }}
        className="proof-viewer-tools"
      >
        <button type="button" className="proof-tool text-xs tabular-nums" onClick={toggleZoom} title={t(!showOriginal && manualZoom === 1 ? "library.original" : "library.fit")}>
          {showOriginal ? t("library.original") : manualZoom === 1 ? t("library.fit")
            : t("library.relativeZoom", { percent: Math.round(manualZoom * 100) })}
        </button>
        {[
          {
            icon: ZoomIn,
            label: t("lightbox.zoomIn"),
            onClick: () => adjustZoom(0.25),
          },
          {
            icon: ZoomOut,
            label: t("lightbox.zoomOut"),
            onClick: () => adjustZoom(-0.25),
          },
          { icon: RotateCcw, label: t("lightbox.reset"), onClick: resetView },
          { icon: Copy, label: t("lightbox.copy"), onClick: handleCopy },
          {
            icon: Download,
            label: t("lightbox.download"),
            onClick: handleDownload,
          },
          ...(onEditImage
            ? [
                {
                  icon: Wand2,
                  label: t("gallery.editImage"),
                  onClick: () => onEditImage(currentImage),
                },
              ]
            : []),
        ].map(({ icon: Icon, label, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            title={label}
            aria-label={label}
            disabled={(Icon === ZoomIn && zoom >= MAX_ZOOM) || (Icon === ZoomOut && zoom <= MIN_ZOOM)}
            className={Icon === Wand2 ? "proof-edit" : Icon === Copy ? "proof-tool proof-start-asset-tools" : "proof-tool"}
          >
            <Icon size={16} strokeWidth={1.8} />{Icon === Wand2 && label}
          </button>
        ))}
        {currentImage?.imageId && (
          <div className="flex h-9 w-9 items-center justify-center">
            <FavoriteButton
              imageId={currentImage.imageId}
              className="h-9 w-9 text-muted hover:bg-subtle hover:text-foreground"
              size={16}
              onClick={() => setShowFolderSelector(true)}
            />
          </div>
        )}
        {onDelete && (
          <>
            <div className="proof-tool-separator" />
            <button
              onClick={handleDelete}
              title={t("lightbox.delete")}
              aria-label={t("lightbox.delete")}
              className="proof-tool"
            >
              <Trash2 size={16} strokeWidth={1.8} />
            </button>
          </>
        )}
      </motion.div>
      {showFolderSelector && currentImage?.imageId && (
        <FolderSelector
          imageId={currentImage.imageId}
          onClose={() => setShowFolderSelector(false)}
        />
      )}
    </motion.div>
  );
}
