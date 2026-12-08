import { IconButton } from "../common/IconButton";
import { useInRouterContext, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useInterfacePreferences } from "../../hooks/useInterfacePreferences";
import { useEffect, useId, useRef, useState } from "react";
import { Calendar, Download, RotateCcw, Trash2, Wand2, X, Folder, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { saveImageToFile, toAssetUrl } from "../../lib/api";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { capturePreviewSource, type PreviewSource } from "../../lib/store";
import { formatLocalDateTime } from "../../lib/utils";
import type { GenerationResult } from "../../types";

interface GenerationDetailPanelProps {
  busy?: boolean;
  result: GenerationResult;
  title: string;
  showSaveButton?: boolean;
  showManageFolders?: boolean;
  onClose: () => void;
  onDelete: (generationId: string) => void;
  onEditImage?: (
    imagePath: string,
    imageId: string,
    generationId: string,
  ) => void;
  onPreview?: (imageIndex: number, source?: PreviewSource) => void;
  onManageFolders?: (imageId: string) => void;
  onRestore?: (generationId: string) => void;
  deleteLabel?: string;
  restoreLabel?: string;
  deletedAtLabel?: string;
}

export default function GenerationDetailPanel({
  busy = false,
  result,
  title,
  showSaveButton = false,
  showManageFolders = true,
  onClose,
  onDelete,
  onEditImage,
  onPreview,
  onManageFolders,
  onRestore,
  deleteLabel,
  restoreLabel,
  deletedAtLabel,
}: GenerationDetailPanelProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const { reduceMotion } = useInterfacePreferences();
  const [docked, setDocked] = useState(
    () => window.matchMedia("(min-width: 1200px)").matches,
  );
  const panelRef = useDialogFocus({
    open: true,
    onClose,
    busy,
    modal: !docked,
  });
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1200px)");
    const update = () => setDocked(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const image = result.images[selectedIndex] ?? result.images[0];
  const currentImagePath = useRef(image?.file_path);
  currentImagePath.current = image?.file_path;
  const savePending = useRef(false);
  const [savingImage, setSavingImage] = useState(false);
  const [saveErrorPath, setSaveErrorPath] = useState<string | null>(null);
  async function saveCurrentImage() {
    if (!image || savePending.current) return;
    const path = image.file_path;
    savePending.current = true;
    setSavingImage(true);
    setSaveErrorPath(null);
    try {
      await saveImageToFile(path);
    } catch {
      if (currentImagePath.current === path) setSaveErrorPath(path);
    } finally {
      savePending.current = false;
      setSavingImage(false);
    }
  }

  const generation = result.generation;
  const inRouter = useInRouterContext();
  let dimensions: { aspect_ratio?: string; resolution?: string } = {};
  try {
    dimensions = JSON.parse(generation.request_metadata ?? "{}") ?? {};
  } catch {
    /* Legacy metadata may not be JSON. */
  }

  useEffect(() => {
    setSelectedIndex(0);
  }, [result.generation.id]);

  return (
    <>
      {!docked && (
        <div
          aria-hidden="true"
          onClick={() => {
            if (!busy) onClose();
          }}
          className="fixed inset-0 z-40 bg-black/35"
        />
      )}
      <motion.div
        ref={panelRef}
        role={docked ? "complementary" : "dialog"}
        aria-modal={docked ? undefined : true}
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={reduceMotion ? false : { x: 40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        exit={reduceMotion ? { opacity: 1 } : { x: 40, opacity: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
        className={`proof-detail studio-panel-strong h-full w-[340px] max-w-full shrink-0 overflow-y-auto border-y-0 border-r-0 ${docked ? "relative" : "fixed inset-y-0 right-0 z-50 shadow-2xl"}`}
      >
        <div className="p-5">
          <div className="proof-detail-header flex items-center justify-between">
            <h3
              id={titleId}
              className="text-sm font-semibold text-foreground tracking-tight"
            >
              {title}
            </h3>
            <button
              onClick={onClose}
              disabled={busy}
              aria-label={t("studio.collection.closeDetail", {
                defaultValue: "Close details",
              })}
              title={t("studio.collection.closeDetail", {
                defaultValue: "Close details",
              })}
              className="focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-subtle"
            >
              <X size={14} />
            </button>
          </div>

          {image && (
            <>
              <motion.div
                initial={false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="proof-detail-preview mb-3 overflow-hidden"
              >
                {onPreview ? (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.currentTarget.focus({ preventScroll: true });
                      onPreview(selectedIndex, capturePreviewSource(event.currentTarget, image.id));
                    }}
                    aria-label={`${t("lightbox.preview")} ${result.generation.prompt}`}
                    title={`${t("lightbox.preview")} ${result.generation.prompt}`}
                    className="focus-ring block w-full cursor-zoom-in text-left"
                  >
                    <img
                      data-preview-image-id={image.id}
                      src={toAssetUrl(image.file_path)}
                      alt={result.generation.prompt}
                      className="w-full"
                    />
                  </button>
                ) : (
                  <img
                    src={toAssetUrl(image.file_path)}
                    alt={result.generation.prompt}
                    className="w-full"
                  />
                )}
              </motion.div>

              {result.images.length > 1 && (
                <div className="mb-4 grid grid-cols-4 gap-2">
                  {result.images.map((item, index) => (
                    <button
                      key={item.id}
                      onClick={() => setSelectedIndex(index)}
                      aria-pressed={index === selectedIndex}
                      aria-label={`${t("lightbox.preview")} ${index + 1}`}
                      title={`${t("lightbox.preview")} ${index + 1}`}
                      className={`focus-ring overflow-hidden rounded-[8px] border transition-colors ${
                        index === selectedIndex
                          ? "border-primary shadow-card"
                          : "border-border-subtle hover:border-border"
                      }`}
                    >
                      <img
                        src={toAssetUrl(item.thumbnail_path || item.file_path)}
                        alt=""
                        className="aspect-square w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="space-y-3">
            <div>
              <span className="text-xs font-medium text-muted">
                {t("gallery.prompt")}
              </span>
              <p className="mt-1 text-sm leading-relaxed text-foreground">
                {generation.prompt}
              </p>
            </div>
            <div className="proof-detail-actions">
              {inRouter && !generation.deleted_at && (
                <RecipeNavigation
                  generationId={generation.id}
                  onClose={onClose}
                />
              )}
              {image && onEditImage && (
                <IconButton
                  onClick={() => onEditImage(image.file_path, image.id, generation.id)}
                  className="focus-ring flex w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-primary/20 py-2.5 text-xs font-medium text-primary transition-colors hover:border-primary/30 hover:bg-primary/6"
                  icon={Wand2}
                  label={t("gallery.editImage")}
                />
              )}
              {showManageFolders && image && (
                <IconButton
                  onClick={() => onManageFolders?.(image.id)}
                  className="studio-control focus-ring h-9 w-9 rounded-lg hover:studio-control-hover"
                  icon={Folder}
                  label={t("favorites.manageFolders")}
                />
              )}
              {showSaveButton && image && (
                <IconButton
                  disabled={savingImage}
                  aria-busy={savingImage}
                  onClick={() => void saveCurrentImage()}
                  className="studio-control focus-ring h-9 w-9 rounded-lg hover:studio-control-hover"
                  icon={Download}
                  label={t("gallery.saveImage")}
                />
              )}
              {saveErrorPath && saveErrorPath === image?.file_path && (
                <p role="alert" className="text-xs text-error">
                  {t("studio.saveImageFailed")}
                </p>
              )}
              {onRestore && (
                <IconButton showLabel
                  disabled={busy}
                  onClick={() => onRestore(generation.id)}
                  className="studio-control focus-ring min-h-9 px-3 rounded-lg hover:studio-control-hover"
                  icon={RotateCcw}
                  label={image ? restoreLabel || t("trash.restore") : t("library.restoreRecord")}
                />
              )}
            </div>
            <div className="proof-detail-meta">
              <MetaRow label={t("gallery.model")} value={generation.engine} />
              <MetaRow
                label={t("gallery.requestKind")}
                value={generation.request_kind === "edit" ? t("settings.llm.edit") : generation.request_kind === "generate" ? t("generate.submit") : generation.request_kind}
              />
              <MetaRow label={t("library.requestedSize")} value={generation.size === "auto" ? t("generate.auto") : generation.size} />
              {image && image.width > 0 && image.height > 0 && <MetaRow label={t("library.actualSize")} value={`${image.width} × ${image.height} px`} />}
              {typeof dimensions.aspect_ratio === "string" && (
                <MetaRow
                  label={t("generate.aspectRatioLabel")}
                  value={dimensions.aspect_ratio}
                />
              )}
              {typeof dimensions.resolution === "string" && (
                <MetaRow
                  label={t("generate.resolutionLabel")}
                  value={dimensions.resolution}
                />
              )}
              <MetaRow
                label={t("gallery.quality")}
                value={generation.quality === "auto" ? t("generate.auto") : t(`generate.quality.${generation.quality}`, { defaultValue: generation.quality })}
              />
              <MetaRow
                label={t("gallery.background")}
                value={generation.background === "auto" ? t("generate.auto") : t(`generate.background.${generation.background}`, { defaultValue: generation.background })}
              />
              <MetaRow
                label={t("gallery.format")}
                value={generation.output_format.toUpperCase()}
              />
              <MetaRow
                label={t("gallery.moderation")}
                value={generation.moderation === "auto" ? t("generate.auto") : t(`generate.moderation.${generation.moderation}`, { defaultValue: generation.moderation })}
              />
              <MetaRow
                label={t("gallery.fidelity")}
                value={t(`generate.inputFidelity.${generation.input_fidelity}`, { defaultValue: generation.input_fidelity })}
              />
              <MetaRow
                label={t("gallery.imageCount")}
                value={String(generation.image_count)}
              />
              <MetaRow
                label={t("gallery.sourceCount")}
                value={String(generation.source_image_count)}
              />
              <MetaRow
                label={t("gallery.compression")}
                value={String(generation.output_compression)}
              />
              <MetaRow label={t("gallery.status")} value={t(`gallery.generationStatus.${generation.status}`, { defaultValue: t("gallery.generationStatus.unknown") })} />
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar size={11} className="text-muted" />
              <span className="text-xs text-muted">
                {formatLocalDateTime(generation.created_at)}
              </span>
            </div>
            {generation.deleted_at && (
              <div className="flex items-center gap-1.5">
                <Trash2 size={11} className="text-muted" />
                <span className="text-xs text-muted">
                  {deletedAtLabel || t("trash.deletedAt")}:{" "}
                  {formatLocalDateTime(generation.deleted_at)}
                </span>
              </div>
            )}
            {generation.source_image_paths.length > 0 && (
              <div className="rounded-[12px] border border-border-subtle bg-subtle/25 p-3">
                <span className="text-xs font-medium text-muted">
                  {t("gallery.sourceImages")}
                </span>
                <div className="mt-2 space-y-1.5">
                  {generation.source_image_paths.map((path) => (
                    <p
                      key={path}
                      className="truncate text-xs text-muted"
                      title={path}
                    >
                      {path}
                    </p>
                  ))}
                </div>
              </div>
            )}
            <div className="border-t border-border-subtle pt-4">
              <IconButton showLabel disabled={busy} onClick={() => onDelete(generation.id)}
                className="studio-control-danger focus-ring" icon={Trash2} label={deleteLabel || t("gallery.delete")} />
            </div>
          </div>


        </div>
      </motion.div>
    </>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-xs font-medium text-muted">
        {label}
      </span>
      <p className="mt-0.5 break-words text-xs text-foreground">{value}</p>
    </div>
  );
}

function RecipeNavigation({
  generationId,
  onClose,
}: {
  generationId: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <div className="grid gap-2">
      {(["edit", "generate"] as const).map((mode) => (
        <IconButton
          type="button"
          key={mode}
          className="studio-control focus-ring min-h-9 rounded-lg px-3 py-2 text-xs"
          onClick={() => {
            onClose();
            navigate("/generate", {
              state: { recipeGenerationId: generationId, recipeMode: mode },
            });
          }}
          icon={mode === "edit" ? SlidersHorizontal : RefreshCw}
          label={t(mode === "edit" ? "recipe.useParameters" : "recipe.regenerate")}
        />
      ))}
    </div>
  );
}
