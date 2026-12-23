import { Copy, Download, MoreHorizontal, Trash2, Wand2 } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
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
  onReuseRecipe?: (generationId: string, mode: "edit" | "generate") => void;
  onDelete?: (generationId: string) => void;
  onEditImage?: (image: ImageItem) => void;
  onFavoriteClick?: (imageId: string) => void;
}

function ImagePreview({
  image,
  isMultiImage,
  maxImageHeight,
}: {
  image: ImageItem;
  isMultiImage: boolean;
  maxImageHeight?: number;
}) {
  const [failed, setFailed] = useState(false);
  const src = (isMultiImage || failed) && image.thumbnail ? image.thumbnail : image.path;
  return <img src={toAssetUrl(src)} alt="Generated"
    className={isMultiImage ? "h-full w-full object-contain" : "proof-single-image"}
    style={!isMultiImage && maxImageHeight ? { maxHeight: maxImageHeight } : undefined}
    onError={() => setFailed(true)} />;
}

function ImageActions({
  img,
  onReuseRecipe,
  onDelete,
  onEditImage,
  onFavoriteClick,
}: { img: ImageItem } & Pick<
  ImageGridProps,
  "onReuseRecipe" | "onDelete" | "onEditImage" | "onFavoriteClick"
>) {
  const { t } = useTranslation();
  const menu = useRef<HTMLDetailsElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: Event) => {
      const details = menu.current;
      if (details && !details.contains(event.target as Node)) details.open = false;
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [menuOpen]);
  function closeMenu() {
    if (!menu.current) return;
    menu.current.open = false;
    menu.current.querySelector("summary")?.focus();
  }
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
            className="focus-ring inline-flex min-h-8 items-center gap-1.5 rounded px-2 text-xs font-medium text-primary hover:bg-subtle"
          />
        )}
        <details
          className="proof-image-more"
          name="proof-image-actions"
          ref={menu}
          onToggle={event => setMenuOpen(event.currentTarget.open)}
          onBlur={({ currentTarget, relatedTarget }) => {
            if (relatedTarget && !currentTarget.contains(relatedTarget)) currentTarget.open = false;
          }}
          onKeyDown={event => {
            if (event.key === "Escape" && menu.current?.open) { event.stopPropagation(); closeMenu(); }
          }}
        >
          <summary className="focus-ring" aria-label={t("library.more")} title={t("library.more")}><MoreHorizontal size={16} /></summary>
          <div className="proof-image-more-menu">
            {onReuseRecipe && (["edit", "generate"] as const).map(mode => (
              <button key={mode} type="button" className="focus-ring" onClick={() => {
                closeMenu();
                onReuseRecipe(img.generationId, mode);
              }}>{t(mode === "edit" ? "recipe.useParameters" : "recipe.regenerate")}</button>
            ))}
            <button type="button" className="focus-ring proof-image-delete" onClick={() => {
              closeMenu();
              onDelete?.(img.generationId);
            }} aria-label={t("lightbox.delete")} title={t("lightbox.delete")}>
              <Trash2 size={16} />{onReuseRecipe && t("lightbox.delete")}
            </button>
          </div>
        </details>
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
  onReuseRecipe,
  images,
  onImageClick,
  onDelete,
  onEditImage,
  onFavoriteClick,
}: ImageGridProps) {
  const { t } = useTranslation();
  const isMultiImage = images.length > 1;
  const [fill, setFill] = useState(false);

  if (images.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className={
        isMultiImage
          ? "proof-image-sheet grid w-full grid-cols-2 gap-3"
          : "w-full min-w-0 max-w-full"
      }
    >
      {images.map((img, i) => (
        <div key={img.path} className={isMultiImage ? "min-w-0" : "flex w-full justify-center"}>
          <div className={`relative overflow-hidden rounded-md border border-border bg-surface ${isMultiImage ? "w-full" : "w-full max-w-[640px]"}`}>
            <button
              type="button"
              aria-label={t("studio.openImage", {
                defaultValue: "Open image {{number}}",
                number: i + 1,
              })}
              data-preview-image-id={img.imageId}
              data-compact-recipe={!!onReuseRecipe}
              data-image-fit={fill ? "fill" : "fit"}
              onClick={() => onImageClick(images, i)}
              className={`focus-ring relative flex cursor-pointer items-center justify-center overflow-hidden bg-canvas ${
                isMultiImage
                  ? "h-60 w-full"
                  : "block w-full"
              }`}
            >
              <ImagePreview image={img} isMultiImage={isMultiImage} maxImageHeight={maxImageHeight} />
            </button>
              {isMultiImage && <span aria-hidden className="pointer-events-none absolute left-2 top-2 z-10 bg-surface px-1.5 py-0.5 text-xs font-medium text-foreground">{i + 1}</span>}
            <div className={isMultiImage ? undefined : "proof-single-actions"}>
              {!isMultiImage && <div className="proof-fit-controls">
                {(["fit", "fill"] as const).map(mode => <button key={mode} type="button"
                  className="proof-fit-toggle focus-ring" aria-pressed={(mode === "fill") === fill}
                  onClick={() => setFill(mode === "fill")}>{t("generationDesign." + mode)}</button>)}
              </div>}
              <ImageActions
                img={img}
                onReuseRecipe={onReuseRecipe}
                onDelete={onDelete}
                onEditImage={onEditImage}
                onFavoriteClick={onFavoriteClick}
              />
            </div>
          </div>
        </div>
      ))}
    </motion.div>
  );
}
