import { Copy, Download, MoreHorizontal, Trash2, Wand2 } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { motion } from "framer-motion";
import { useMemo, useRef, useState } from "react";
import {
  toAssetUrl,
  copyImageToClipboard,
  saveImageToFile,
} from "../../lib/api";

import { useTranslation } from "react-i18next";
import FavoriteButton from "../favorites/FavoriteButton";

interface ImageItem {
  path: string;
  thumbnail?: string;
  imageId: string;
  generationId: string;
}

interface ImageGridProps {
  maxImageHeight?: number;
  images: ImageItem[];
  onImageClick: (images: ImageItem[], index: number) => void;
  onDelete?: (generationId: string) => void;
  onEditImage?: (image: ImageItem) => void;
  onFavoriteClick?: (imageId: string) => void;
}

function ImagePreview({
  image,
  isMultiImage,
}: {
  image: ImageItem;
  isMultiImage: boolean;
}) {
  const primarySrc = useMemo(() => {
    if (isMultiImage) {
      return image.thumbnail || image.path;
    }
    return image.path;
  }, [image.path, image.thumbnail, isMultiImage]);
  const [src, setSrc] = useState(primarySrc);

  return (
    <img
      src={toAssetUrl(src)}
      alt="Generated"
      className={`block h-full rounded-lg ${
        isMultiImage
          ? "w-full object-contain"
          : "w-auto max-w-full object-contain object-center"
      }`}
      loading="lazy"
      onError={() => {
        if (!isMultiImage && image.thumbnail && src !== image.thumbnail) {
          setSrc(image.thumbnail);
        }
      }}
    />
  );
}

function ImageActions({
  img,
  onDelete,
  onEditImage,
  onFavoriteClick,
}: { img: ImageItem } & Pick<
  ImageGridProps,
  "onDelete" | "onEditImage" | "onFavoriteClick"
>) {
  const { t } = useTranslation();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  async function perform(kind: "copy" | "save") {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      await (kind === "copy"
        ? copyImageToClipboard(img.path)
        : saveImageToFile(img.path));
      setCopied(kind === "copy");
    } catch {
      setError(
        t(kind === "copy" ? "studio.copyFailed" : "studio.saveImageFailed"),
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <div className="proof-image-actions mx-auto flex w-fit max-w-full flex-wrap items-center gap-1 border-t border-border-subtle px-2 py-1">
        <button
          onClick={(event) => {
            event.stopPropagation();
            void perform("copy");
          }}
          disabled={busy}
          aria-busy={busy}
          aria-label={t("lightbox.copy")}
          title={t("lightbox.copy")}
          className="focus-ring inline-flex h-10 w-10 items-center justify-center rounded-lg text-xs text-foreground hover:bg-subtle"
        >
          <Copy size={16} />
        </button>
        <button
          onClick={(event) => {
            event.stopPropagation();
            void perform("save");
          }}
          disabled={busy}
          aria-busy={busy}
          aria-label={t("lightbox.download")}
          title={t("lightbox.download")}
          className="focus-ring inline-flex h-10 w-10 items-center justify-center rounded-lg text-xs text-foreground hover:bg-subtle"
        >
          <Download size={16} />
        </button>
        {onEditImage && (
          <IconButton
            icon={Wand2}
            label={t("lightbox.edit")}
            onClick={(event) => {
              event.stopPropagation();
              onEditImage(img);
            }}
            className="focus-ring mr-auto inline-flex min-h-8 items-center gap-1.5 rounded px-2 text-xs font-medium text-primary hover:bg-subtle"
          />
        )}
        <details className="proof-image-more">
          <summary className="focus-ring" aria-label={t("projects.manage")} title={t("projects.manage")}><MoreHorizontal size={16} /></summary>
          <div className="proof-image-more-menu">
        <button
          onClick={(event) => {
            event.stopPropagation();
            onDelete?.(img.generationId);
          }}
          aria-label={t("lightbox.delete")}
          title={t("lightbox.delete")}
          className="focus-ring inline-flex h-10 w-10 items-center justify-center rounded-lg text-xs text-foreground hover:bg-subtle"
        >
          <Trash2 size={16} />
        </button>
          </div>
        </details>
        <div className="w-px h-5 bg-border mx-1" />
        <div onClick={(event) => event.stopPropagation()}>
          <FavoriteButton
            imageId={img.imageId}
            size={16}
            openSelector={
              onFavoriteClick ? () => onFavoriteClick(img.imageId) : undefined
            }
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="px-3 pb-2 text-xs text-error">
          {error}
        </p>
      )}
      {copied && (
        <p role="status" className="px-3 pb-2 text-xs text-muted">
          {t("studio.copied")}
        </p>
      )}
    </>
  );
}

export default function ImageGrid({
  maxImageHeight,
  images,
  onImageClick,
  onDelete,
  onEditImage,
  onFavoriteClick,
}: ImageGridProps) {
  const { t } = useTranslation();
  const isMultiImage = images.length > 1;

  if (images.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className={
        isMultiImage
          ? "proof-image-sheet grid w-full grid-cols-2 gap-3"
          : "inline-flex flex-col items-start"
      }
    >
      {images.map((img, i) => (
        <div key={img.path} className={isMultiImage ? "min-w-0" : "w-fit"}>
          <div className="relative overflow-hidden rounded-md border border-border bg-surface">
            <button
              type="button"
              aria-label={t("studio.openImage", {
                defaultValue: "Open image {{number}}",
                number: i + 1,
              })}
              title={t("studio.openImage", {
                defaultValue: "Open image {{number}}",
                number: i + 1,
              })}
              style={
                !isMultiImage && maxImageHeight
                  ? { height: `${maxImageHeight}px` }
                  : undefined
              }
              data-preview-image-id={img.imageId}
              onClick={() => onImageClick(images, i)}
              className={`focus-ring relative flex cursor-pointer items-center justify-center overflow-hidden bg-canvas ${
                isMultiImage
                  ? "h-60 w-full"
                  : "inline-block h-[min(52cqh,520px)] w-fit max-w-full"
              }`}
            >
              <ImagePreview image={img} isMultiImage={isMultiImage} />
            </button>
              {isMultiImage && <span aria-hidden className="pointer-events-none absolute left-2 top-2 z-10 bg-surface px-1.5 py-0.5 text-xs font-medium text-foreground">{i + 1}</span>}
            <ImageActions
              img={img}
              onDelete={onDelete}
              onEditImage={onEditImage}
              onFavoriteClick={onFavoriteClick}
            />
          </div>
        </div>
      ))}
    </motion.div>
  );
}
