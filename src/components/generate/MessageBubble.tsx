import { ScanEye, ChevronDown, ChevronUp, ImagePlay, MessageSquareMore, Pencil, RefreshCw, RotateCcw, SlidersHorizontal, Sparkles, Star } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useState } from "react";
import { motion } from "framer-motion";

import { formatLocalDateTime } from "../../lib/utils";
import HistoryImage from "../common/HistoryImage";
import type { Message, MessageImage, PromptAgentMessage } from "../../types";
import CancelGenerationButton from "./CancelGenerationButton";
import ImageGrid from "./ImageGrid";
import GenerationLoadingScene from "./GenerationLoadingScene";
import { useTranslation } from "react-i18next";

interface MessageBubbleProps {
  message?: Message;
  agentMessage?: PromptAgentMessage;
  onImageClick?: (images: MessageImage[], index: number) => void;
  onDelete?: (generationId: string) => void;
  onEditImage?: (image: MessageImage) => void;
  onReferenceRelinked?: () => void;
  onEditPrompt?: (message: Message) => void;
  onFavoritePrompt?: (message: Message) => void;
  isPromptFavorited?: boolean;
  onFavoriteClick?: (imageId: string) => void;
  onRetry?: (message: Message) => void;
  onReuseRecipe?: (generationId: string, mode: "edit" | "generate") => void;
  onAcceptAgentDraft?: (message: PromptAgentMessage) => void;
  onContinueAgentDraft?: (message: PromptAgentMessage) => void;
  onEditAgentDraft?: (message: PromptAgentMessage) => void;
  compact?: boolean;
  chatViewportHeight?: number;
}

export default function MessageBubble({
  message,
  onImageClick,
  onDelete,
  onEditImage,
  onReferenceRelinked,
  onEditPrompt,
  onFavoritePrompt,
  isPromptFavorited,
  onFavoriteClick,
  onRetry,
  onReuseRecipe,
  agentMessage,
  onAcceptAgentDraft,
  onContinueAgentDraft,
  onEditAgentDraft,
  compact = false,
  chatViewportHeight,
}: MessageBubbleProps) {
  const { t } = useTranslation();
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const missingCount = message?.sourceImages?.filter(image => missing.has(image.imageId + image.path)).length ?? 0;
  const [promptExpanded, setPromptExpanded] = useState(false);
  const promptIsLong =
    (message?.content.length ?? 0) > 280 ||
    (message?.content.split("\n").length ?? 0) > 3;
  const sourceImageMaxHeight =
    chatViewportHeight && chatViewportHeight > 0
      ? `${Math.round(chatViewportHeight * 0.8)}px`
      : undefined;
  const compactRecipe = compact && message?.status === "complete" && !!message.images?.length && !!message.generationId && !!onReuseRecipe;
  const previewHeight = chatViewportHeight
    ? Math.min(520, Math.max(160, chatViewportHeight - 192) + (compactRecipe ? 36 : 0))
    : undefined;
  const hasSourceImages = Boolean(message?.sourceImages?.length);

  if (agentMessage) {
    const isUser = agentMessage.role === "user";
    if (isUser) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          data-message-role="user"
          className="flex justify-start"
        >
          <div className="max-w-[68%] rounded-xl border border-border-subtle bg-surface px-5 py-2.5 text-foreground shadow-card">
            <p className="text-sm leading-[1.65] text-foreground whitespace-pre-wrap">
              {agentMessage.content}
            </p>
            {agentMessage.visual_context && (
              agentMessage.visual_context.text_only
                ? <p className="mt-2 text-body-sm text-muted">{t("promptVision.textOnly")}</p>
                : <details className="mt-3 border-t border-border-subtle pt-2 text-body-sm text-muted">
                    <summary
                      aria-label={t("promptVision.summary", {
                        count: agentMessage.visual_context.image_hashes.length,
                      })}
                      title={t("promptVision.summary", { count: agentMessage.visual_context.image_hashes.length })}
                      className="studio-icon-button focus-ring inline-flex cursor-pointer list-none items-center justify-center rounded-lg [&::-webkit-details-marker]:hidden"
                    >
                      <ScanEye size={17} aria-hidden="true" />
                    </summary>
                    <div className="mt-2 space-y-3">
                      {agentMessage.visual_context.source_image_indices?.length ? <p>{t("promptVision.sourcePositions", { positions: agentMessage.visual_context.source_image_indices.join(", ") })}</p> : null}
                      {(["observations", "preserve", "changes"] as const).map((field) => agentMessage.visual_context?.[field].length ? <div key={field}>
                        <p className="font-medium text-foreground">{t(`promptVision.${field}`)}</p>
                        <ul className="mt-1 list-disc space-y-1 pl-4">{agentMessage.visual_context[field].map((line, index) => <li key={index} className="break-words">{line}</li>)}</ul>
                      </div> : null)}
                    </div>
                  </details>
            )}
          </div>
        </motion.div>
      );
    }

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        data-message-role="assistant"
        className="flex items-start justify-start gap-3"
      >
        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-primary">
          <Sparkles size={14} className="text-primary" strokeWidth={2.5} />
        </div>
        <div className="studio-card max-w-[min(78vw,760px)] rounded-xl  px-5 py-3.5">
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
            {agentMessage.content}
          </p>
          {agentMessage.draft_prompt && agentMessage.ready_to_generate && (
            <div className="proof-agent-draft">
              <p className="text-xs font-semibold text-muted">
                {t("generate.agent.finalPrompt")}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {agentMessage.draft_prompt}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <IconButton
                  icon={ImagePlay}
                  label={t("generate.agent.acceptAndGenerate")}
                  className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                  onClick={() => onAcceptAgentDraft?.(agentMessage)}
                />
                <IconButton
                  icon={MessageSquareMore}
                  label={t("generate.agent.continueRefining")}
                  className="rounded-md border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground"
                  onClick={() => onContinueAgentDraft?.(agentMessage)}
                />
                <IconButton
                  icon={Pencil}
                  label={t("generate.agent.editManually")}
                  className="rounded-md border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground"
                  onClick={() => onEditAgentDraft?.(agentMessage)}
                />
              </div>
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  if (!message) return null;

  if (message.role === "user") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        data-message-role="user"
        className="flex justify-center"
      >
        <div className="proof-prompt-record group min-w-0 bg-transparent text-foreground selection:bg-primary/15">
          <div className="proof-prompt-heading flex min-h-7 items-center gap-2">
            <span className="text-xs font-medium text-foreground">
              {t("studio.prompt", { defaultValue: "Prompt" })}
            </span>
            <time
              dateTime={message.createdAt}
              title={formatLocalDateTime(message.createdAt)}
              className="min-w-0 truncate text-xs tabular-nums text-muted"
            >
              {formatLocalDateTime(message.createdAt)}
            </time>
            {(onFavoritePrompt || onEditPrompt) && (
              <div
                data-context-actions
                className="ml-auto flex shrink-0 items-center gap-1"
              >
                {onFavoritePrompt && (
                  <button
                    type="button"
                    onClick={() => onFavoritePrompt(message)}
                    aria-pressed={isPromptFavorited}
                    aria-label={t(
                      isPromptFavorited
                        ? "generate.removePromptFavorite"
                        : "generate.favoritePrompt",
                    )}
                    title={t(
                      isPromptFavorited
                        ? "generate.removePromptFavorite"
                        : "generate.favoritePrompt",
                    )}
                    className={`focus-ring flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-surface ${isPromptFavorited ? "text-primary" : "text-muted hover:text-foreground"}`}
                  >
                    <Star
                      size={15}
                      fill={isPromptFavorited ? "currentColor" : "none"}
                    />
                  </button>
                )}
                {onEditPrompt && (
                  <button
                    type="button"
                    onClick={() => onEditPrompt(message)}
                    aria-label={t("generate.editPrompt")}
                    title={t("generate.editPrompt")}
                    className="focus-ring flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-foreground"
                  >
                    <Pencil size={15} />
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="proof-prompt-content">
            <div className="min-w-0">
              <p
                className={`${promptIsLong && !promptExpanded ? "line-clamp-3" : ""} whitespace-pre-wrap break-words text-sm leading-6 text-foreground`}
              >
                {message.content}
              </p>
              {promptIsLong && (
                <IconButton
                  icon={promptExpanded ? ChevronUp : ChevronDown}
                  label={t(promptExpanded ? "studio.collapsePrompt" : "studio.expandPrompt", {
                    defaultValue: promptExpanded ? "Show less" : "Show full prompt",
                  })}
                  aria-expanded={promptExpanded}
                  onClick={() => setPromptExpanded(!promptExpanded)}
                  className="focus-ring mt-2 min-h-8 rounded-lg text-xs font-medium text-primary"
                />
              )}
            </div>
            {hasSourceImages && (
              <div className="proof-reference-group">
                {missingCount > 0 && <p className="text-xs text-muted">{t("generationDesign.missingReferences",{count:missingCount})}</p>}
                <div className="proof-prompt-references">
                {message.sourceImages?.map((image, index) => (
                  <div
                    key={`${image.path}-${index}`}
                    className="overflow-hidden rounded-lg border border-border-subtle bg-surface"
                  >
                    <HistoryImage owner="generation" recordId={image.generationId} index={index} compact onUnavailable={() => setMissing(previous => new Set(previous).add(image.imageId + image.path))}
                      onRelink={() => {
                        setMissing(previous => { const next = new Set(previous); next.delete(image.imageId + image.path); return next; });
                        onReferenceRelinked?.();
                      }} path={image.path} thumbnail={image.thumbnailPath}
                      className="block h-8 w-auto max-w-12 object-contain"
                      style={
                        sourceImageMaxHeight
                          ? { maxHeight: sourceImageMaxHeight }
                          : undefined
                      }
                    />
                  </div>
                ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  // Assistant message
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      data-message-role="assistant"
      className="flex items-start justify-start gap-3"
    >
      <div className="min-w-0 w-full">
          {message.status === "processing" && (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden rounded-xl "
            >
              <GenerationLoadingScene
                stage={message.jobStage}
                preview={message.partialPreview}
                height={previewHeight}
              />
              {message.activeJobId &&
                <CancelGenerationButton jobId={message.activeJobId} />}
            </motion.div>
          )}

          {message.status === "complete" &&
            message.images &&
            message.images.length > 0 && (
              <motion.div
                key="image"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="flex w-full max-w-full justify-center bg-canvas"
              >
                <ImageGrid
                  onReuseRecipe={compactRecipe ? onReuseRecipe : undefined}
                  maxImageHeight={previewHeight}
                  images={message.images.map((image) => ({
                    path: image.path,
                    thumbnail: image.thumbnailPath,
                    imageId: image.imageId,
                    generationId: image.generationId,
                  }))}
                  onImageClick={(images, idx) =>
                    onImageClick?.(
                      images.map((image) => ({
                        imageId: image.imageId,
                        generationId: image.generationId,
                        path: image.path,
                        thumbnailPath: image.thumbnail,
                      })),
                      idx,
                    )
                  }
                  onDelete={onDelete}
                  onEditImage={
                    onEditImage
                      ? (image) =>
                          onEditImage({
                            imageId: image.imageId,
                            generationId: image.generationId,
                            path: image.path,
                            thumbnailPath: image.thumbnail,
                          })
                      : undefined
                  }
                  onFavoriteClick={onFavoriteClick}
                />
              </motion.div>
            )}

          {message.status === "cancelled" && <p role="status" className="text-sm text-muted">{t("generate.cancelledTask")}</p>}

          {message.status === "failed" && (
            <div
              key="error"
              className="studio-card rounded-xl border border-error/20 px-4 py-3"
            >
              <motion.div
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="whitespace-pre-wrap break-words text-sm text-error"
              >
                {message.error || t("generate.generationFailed")}
              </motion.div>
              {message.retryRequest && onRetry && (
                <IconButton
                  icon={RotateCcw}
                  label={t("generate.retry")}
                  onClick={() => onRetry(message)}
                  className="studio-control focus-ring mt-3 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium hover:studio-control-hover"
                />
              )}
            </div>
          )}
        {message.generationId &&
          message.status !== "processing" &&
          !compactRecipe && onReuseRecipe && (
            <div className="proof-turn-actions">
              <IconButton
                icon={SlidersHorizontal}
                label={t("recipe.useParameters")}
                onClick={() => onReuseRecipe(message.generationId!, "edit")}
                className="studio-control-subtle focus-ring rounded-lg text-xs"
              />
              <IconButton
                showLabel icon={RefreshCw}
                label={t("recipe.regenerate")}
                onClick={() => onReuseRecipe(message.generationId!, "generate")}
                className="studio-control-subtle focus-ring rounded-lg text-xs"
              />
            </div>
          )}


      </div>
    </motion.div>
  );
}
