import { ArrowUp, BrainCircuit, ImagePlus, ListX, Loader2, RotateCcw, Settings, SendHorizontal, Sparkles, Undo2, Wand2, X, AlertCircle } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { motion, AnimatePresence } from "framer-motion";

import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/api";
import { getImageModelCatalogEntry } from "../../lib/modelCatalog";
import {
  useLlmConfigsQuery,
  useOptimizePromptMutation,
} from "../../features/llm/queries";
import type {
  ComposerMode,
  ImageAdvancedOptions,
  EditSourceImage,
  ImageBackground,
  ImageInputFidelity,
  ImageModeration,
  ImageModel,
  ImageOutputFormat,
  ImageQuality,
  ImageSize,
} from "../../types";
import GenerationParameters from "./GenerationParameters";
import { image26ValidationError } from "../../lib/image26Options";
import OptimizePromptModal from "./OptimizePromptModal";
import type { TFunction } from "i18next";

// Source image card component with error handling
function SourceImageCard({
  source,
  isVisualThinking,
  agentTextOnly,
  selectedVisualPaths,
  onToggleSelection,
  onRemove,
  t,
}: {
  source: EditSourceImage;
  isVisualThinking: boolean;
  agentTextOnly?: boolean;
  selectedVisualPaths: string[];
  onToggleSelection: (path: string, checked: boolean) => void;
  onRemove: () => void;
  t: TFunction;
}) {
  const [imageError, setImageError] = useState(false);
  const isSelected = selectedVisualPaths.includes(source.path);
  const isDisabled = !isSelected && selectedVisualPaths.length >= 3;

  return (
    <div className="studio-card relative overflow-hidden rounded-[12px]">
      {imageError ? (
        <div
          className={`flex flex-col items-center justify-center gap-1 bg-surface-muted ${
            isVisualThinking ? "h-16 w-16" : "h-12 w-12"
          }`}
        >
          <AlertCircle size={16} className="text-muted" />
          <span className="text-[10px] text-muted">{t("generate.imageUnavailable", { defaultValue: "不可用" })}</span>
        </div>
      ) : (
        <img
          src={toAssetUrl(source.path)}
          alt={source.label}
          className={isVisualThinking ? "h-16 w-16 object-cover" : "h-12 w-12 object-cover"}
          onError={() => setImageError(true)}
        />
      )}
      {isVisualThinking && !agentTextOnly && (
        <label className="absolute bottom-0 left-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-tr-lg bg-surface/95">
          <input
            type="checkbox"
            aria-label={t("promptVision.selectReference", { name: source.label })}
            checked={isSelected}
            disabled={isDisabled}
            onChange={(event) => onToggleSelection(source.path, event.target.checked)}
            className="focus-ring h-4 w-4 accent-primary disabled:cursor-not-allowed disabled:opacity-40"
          />
        </label>
      )}
      <button
        onClick={onRemove}
        className="focus-ring absolute right-1 top-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-black/60 text-white transition-colors hover:bg-black/80"
        aria-label={t("generate.removeSource")}
        title={t("generate.removeSource")}
      >
        <X size={12} />
      </button>
      <div className="max-w-20 truncate px-2 py-1 text-xs text-muted">
        {source.label}
      </div>
    </div>
  );
}

export interface GenerationComposerProps {
  interactionDisabled?: boolean;
  advancedOptions?: ImageAdvancedOptions;
  onAdvancedOptionsChange?: (options: ImageAdvancedOptions) => void;
  outputCompression?: number;
  onOutputCompressionChange?: (value: number) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  prompt: string;
  imageModel: ImageModel;
  size?: ImageSize;
  aspectRatio?: string;
  resolution?: string;
  onSizeChange?: (size: ImageSize) => void;
  onAspectRatioChange?: (ratio: string) => void;
  onResolutionChange?: (resolution: string) => void;
  quality: ImageQuality;
  background: ImageBackground;
  outputFormat: ImageOutputFormat;
  moderation: ImageModeration;
  inputFidelity: ImageInputFidelity;
  imageCount: number;
  editSources: EditSourceImage[];
  editingPromptMessageId: string | null;
  onPromptChange: (value: string) => void;
  onModelChange: (model: ImageModel) => void;
  onQualityChange: (quality: ImageQuality) => void;
  onBackgroundChange: (background: ImageBackground) => void;
  onOutputFormatChange: (outputFormat: ImageOutputFormat) => void;
  onModerationChange: (moderation: ImageModeration) => void;
  onInputFidelityChange: (inputFidelity: ImageInputFidelity) => void;
  onImageCountChange: (imageCount: number) => void;
  onAddUploadedSources: () => void;
  onClearEditSources: () => void;
  onRemoveEditSource: (sourceId: string) => void;
  onCancelPromptEdit: () => void;
  onGenerate: () => void;
  composerMode: ComposerMode;
  onComposerModeChange: (mode: ComposerMode) => void;
  onDeepThinkingSend: () => void;
  promptAgentConfigId?: string;
  onPromptAgentConfigChange?: (configId: string, userInitiated?: boolean) => void;
  isPromptAgentRunning?: boolean;
  agentVisualSourcePaths?: string[];
  onAgentVisualSourcePathsChange?: (paths: string[]) => void;
  agentTextOnly?: boolean;
  onAgentTextOnlyChange?: (enabled: boolean) => void;
  promptAgentError?: string | null;
  onRetryPromptAgent?: () => void;
  onReviewRecipe?: () => void;
  providerName?: string;
  blank?: boolean;
  previewShowsSources?: boolean;
  onConfigureProvider?: () => void;
  isGenerating?: boolean;
}

export default function GenerationComposer({
  interactionDisabled = false,
  advancedOptions = {},
  onAdvancedOptionsChange,
  outputCompression,
  onOutputCompressionChange,
  textareaRef,
  prompt,
  imageModel,
  size = "auto",
  aspectRatio,
  resolution,
  onSizeChange,
  onAspectRatioChange,
  onResolutionChange,
  quality,
  background,
  outputFormat,
  moderation,
  inputFidelity,
  imageCount,
  editSources,
  editingPromptMessageId,
  onPromptChange,
  onModelChange,
  onQualityChange,
  onBackgroundChange,
  onOutputFormatChange,
  onModerationChange,
  onInputFidelityChange,
  onImageCountChange,
  onAddUploadedSources,
  onClearEditSources,
  onRemoveEditSource,
  onCancelPromptEdit,
  onGenerate,
  composerMode,
  onComposerModeChange,
  onDeepThinkingSend,
  promptAgentConfigId,
  onPromptAgentConfigChange,
  isPromptAgentRunning = false,
  agentVisualSourcePaths,
  onAgentVisualSourcePathsChange,
  agentTextOnly = false,
  onAgentTextOnlyChange,
  promptAgentError,
  onRetryPromptAgent,
  onReviewRecipe,
  providerName,
  blank,
  previewShowsSources,
  onConfigureProvider,
  isGenerating = false,
}: GenerationComposerProps) {
  const { t } = useTranslation();
  const configSelectRef = useRef<HTMLSelectElement>(null);

  // ── Optimize state ──────────────────────────────────────────────────────────
  const [optimizeError, setOptimizeError] = useState<string | null>(null);
  const [optimizeOriginalPrompt, setOptimizeOriginalPrompt] = useState("");
  const [optimizedPrompt, setOptimizedPrompt] = useState("");
  const [showOptimizeModal, setShowOptimizeModal] = useState(false);
  const [selectedConfigId, setSelectedConfigId] = useState<string>("");
  const [selectedMultimodalConfigId, setSelectedMultimodalConfigId] =
    useState<string>("");

  const { data: llmConfigs = [], isSuccess: configsLoaded } = useLlmConfigsQuery();

  const enabledPromptConfigs = useMemo(
    () =>
      llmConfigs.filter(
        (c) =>
          c.enabled &&
          (c.capability === "text" || c.capability === "multimodal"),
      ),
    [llmConfigs],
  );

  const enabledMultimodalConfigs = useMemo(
    () => llmConfigs.filter((c) => c.enabled && c.capability === "multimodal"),
    [llmConfigs],
  );

  const optimizeMutation = useOptimizePromptMutation();

  // Auto-select a single text prompt optimizer. Multimodal LLMs can also optimize text-only prompts.
  useEffect(() => {
    if (enabledPromptConfigs.length === 1) {
      setSelectedConfigId(enabledPromptConfigs[0].id);
    } else if (enabledPromptConfigs.length === 0) {
      setSelectedConfigId("");
    } else if (
      selectedConfigId &&
      !enabledPromptConfigs.find((c) => c.id === selectedConfigId)
    ) {
      setSelectedConfigId("");
    }
  }, [enabledPromptConfigs, selectedConfigId]);

  // Auto-select single multimodal config; clear selection if chosen config is removed
  useEffect(() => {
    if (enabledMultimodalConfigs.length === 1) {
      setSelectedMultimodalConfigId(enabledMultimodalConfigs[0].id);
    } else if (enabledMultimodalConfigs.length === 0) {
      setSelectedMultimodalConfigId("");
    } else if (
      selectedMultimodalConfigId &&
      !enabledMultimodalConfigs.find((c) => c.id === selectedMultimodalConfigId)
    ) {
      setSelectedMultimodalConfigId("");
    }
  }, [enabledMultimodalConfigs, selectedMultimodalConfigId]);

  // Clear error when prompt changes
  useEffect(() => {
    setOptimizeError(null);
  }, [prompt]);

  const hasEditSources = editSources.length > 0;
  const isVisualThinking = composerMode === "deep-thinking" && hasEditSources;
  const uniqueSourcePaths = [...new Set(editSources.map((source) => source.path))];
  const selectedVisualPaths = (agentVisualSourcePaths ?? (uniqueSourcePaths.length <= 3 ? uniqueSourcePaths : []))
    .filter((path) => uniqueSourcePaths.includes(path));
  const requiresVisionConfig = hasEditSources && !(isVisualThinking && agentTextOnly);
  const activeOptimizeConfigCount = hasEditSources
    ? enabledMultimodalConfigs.length
    : enabledPromptConfigs.length;

  const localOptimizeConfigId = hasEditSources
    ? enabledMultimodalConfigs.length === 1
      ? enabledMultimodalConfigs[0].id
      : selectedMultimodalConfigId
    : enabledPromptConfigs.length === 1
      ? enabledPromptConfigs[0].id
      : selectedConfigId;

  const agentConfigs = requiresVisionConfig ? enabledMultimodalConfigs : enabledPromptConfigs;
  const effectiveConfigId = promptAgentConfigId === undefined
    ? requiresVisionConfig ? localOptimizeConfigId : enabledPromptConfigs.length === 1 ? enabledPromptConfigs[0].id : selectedConfigId
    : agentConfigs.some((config) => config.id === promptAgentConfigId)
      ? promptAgentConfigId
      : agentConfigs.length === 1 ? agentConfigs[0].id : "";
  const effectiveOptimizeConfigId = composerMode === "deep-thinking" &&
    (!hasEditSources || enabledMultimodalConfigs.some((config) => config.id === effectiveConfigId))
      ? effectiveConfigId : localOptimizeConfigId;
  const displayedTextConfigId = composerMode === "deep-thinking" ? effectiveConfigId : selectedConfigId;
  const displayedMultimodalConfigId = composerMode === "deep-thinking" ? effectiveConfigId : selectedMultimodalConfigId;

  useEffect(() => {
    // Query hydration must not clear a restored choice or invalidate an in-flight draft.
    if (configsLoaded && effectiveConfigId !== promptAgentConfigId) onPromptAgentConfigChange?.(effectiveConfigId);
  }, [configsLoaded, effectiveConfigId, promptAgentConfigId, onPromptAgentConfigChange]);

  const handleOptimize = useCallback(async () => {
    const trimmed = prompt.trim();
    if (optimizeMutation.isPending) return;
    if (isGenerating) {
      setOptimizeError(t("generate.llm.generating"));
      return;
    }
    if (!trimmed) {
      setOptimizeError(t("generate.llm.emptyPrompt"));
      return;
    }
    if (activeOptimizeConfigCount === 0) {
      setOptimizeError(
        hasEditSources
          ? t("generate.llm.noMultimodalConfig")
          : t("generate.llm.noPromptConfig"),
      );
      return;
    }
    if (!effectiveOptimizeConfigId) {
      setOptimizeError(t("generate.llm.selectConfigFirst"));
      configSelectRef.current?.focus();
      return;
    }

    setOptimizeError(null);
    setOptimizeOriginalPrompt(trimmed);

    const imagePaths =
      hasEditSources && editSources.length > 0
        ? editSources.slice(0, 3).map((s) => s.path)
        : undefined;

    try {
      const result = await optimizeMutation.mutateAsync({
        prompt: trimmed,
        configId: effectiveOptimizeConfigId,
        imagePaths,
      });
      setOptimizedPrompt(result);
      setShowOptimizeModal(true);
    } catch (e) {
      setOptimizeError(e instanceof Error ? e.message : String(e));
    }
  }, [
    prompt,
    optimizeMutation,
    isGenerating,
    t,
    activeOptimizeConfigCount,
    hasEditSources,
    effectiveOptimizeConfigId,
    editSources,
  ]);

  const handleUseOptimized = useCallback(() => {
    onPromptChange(optimizedPrompt);
    setShowOptimizeModal(false);
    setOptimizedPrompt("");
    setOptimizeOriginalPrompt("");
  }, [optimizedPrompt, onPromptChange]);

  const handleKeepOriginal = useCallback(() => {
    setShowOptimizeModal(false);
    setOptimizedPrompt("");
    setOptimizeOriginalPrompt("");
  }, []);

  // ── Model catalog ───────────────────────────────────────────────────────────
  const modelCatalogEntry = getImageModelCatalogEntry(imageModel);
  const validationError = image26ValidationError({
    model: imageModel,
    format: outputFormat,
    size,
    count: imageCount,
    background,
    editing: hasEditSources,
    options: advancedOptions,
    compression: outputCompression,
  });
  const showSourceEditing = modelCatalogEntry.supportsEdit;
  const cannotSubmit =
    interactionDisabled ||
    (!onReviewRecipe && !!validationError) ||
    (!onReviewRecipe && !prompt.trim()) ||
    isGenerating ||
    optimizeMutation.isPending ||
    isPromptAgentRunning ||
    (!onReviewRecipe && isVisualThinking && !agentTextOnly && (selectedVisualPaths.length === 0 || selectedVisualPaths.length > 3));
  const submit =
    onReviewRecipe ?? (composerMode === "deep-thinking" ? onDeepThinkingSend : onGenerate);
  const setupPrimary = !!onConfigureProvider && composerMode === "direct" && !onReviewRecipe;
  const submitLabel = t(setupPrimary ? "generate.configureProvider" : onReviewRecipe ? "recipe.retrySettings" : "generate.submit");

  const parameters = (
    <GenerationParameters
      interactionDisabled={interactionDisabled || isPromptAgentRunning}
      onConfigureProvider={onConfigureProvider}
      providerName={providerName}
      advancedOptions={advancedOptions}
      onAdvancedOptionsChange={onAdvancedOptionsChange}
      outputCompression={outputCompression}
      onOutputCompressionChange={onOutputCompressionChange}
      imageModel={imageModel}
      size={size}
      aspectRatio={aspectRatio}
      resolution={resolution}
      onSizeChange={onSizeChange}
      onAspectRatioChange={onAspectRatioChange}
      onResolutionChange={onResolutionChange}
      quality={quality}
      background={background}
      outputFormat={outputFormat}
      moderation={moderation}
      inputFidelity={inputFidelity}
      imageCount={imageCount}
      editSources={editSources}
      onModelChange={onModelChange}
      onQualityChange={onQualityChange}
      onBackgroundChange={onBackgroundChange}
      onOutputFormatChange={onOutputFormatChange}
      onModerationChange={onModerationChange}
      onInputFidelityChange={onInputFidelityChange}
      onImageCountChange={onImageCountChange}
    />
  );

  return (
    <>

            {promptAgentError && <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-surface px-5 py-3 text-body-sm">
              <p className="min-w-0 flex-1 text-error">{promptAgentError}</p>
              <IconButton
                icon={RotateCcw}
                label={t("promptVision.retry")}
                disabled={isPromptAgentRunning || isGenerating || interactionDisabled}
                onClick={onRetryPromptAgent}
                className="focus-ring rounded-lg border border-control-border px-3 py-2 text-foreground disabled:opacity-50"
              />
            </div>}

      <div data-blank={blank || undefined} className="generation-composer proof-composer">
        <div className="mx-auto w-full generation-column">
          {blank && <h2 className="compose-heading">{t("generate.emptyTitle")}</h2>}
          <div
            data-testid="generation-command-surface"
            className="relative flex w-full min-h-0 flex-col gap-2"
          >
            <div className="generation-composer-scroll min-h-0 overflow-y-auto">
              {editingPromptMessageId && (
                <div className="mb-3 flex items-center justify-between gap-3 rounded-[12px] border border-primary/12 bg-primary/6 px-3 py-2">
                  <div className="text-xs font-medium text-foreground">
                    {t("generate.editingPrompt")}
                  </div>
                  <IconButton
                    icon={Undo2}
                    label={t("generate.cancelEditPrompt")}
                    onClick={onCancelPromptEdit}
                    className="focus-ring rounded-[8px] px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/8 hover:text-primary"
                  />
                </div>
              )}

              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={(e) => onPromptChange(e.target.value)}
                placeholder={
                  editSources.length > 0
                    ? t("generate.editPlaceholder")
                    : t("generate.placeholder")
                }
                aria-label={t("studio.prompt", { defaultValue: "Prompt" })}
                onKeyDown={(event) => {
                  if (
                    event.key !== "Enter" ||
                    !(event.metaKey || event.ctrlKey) ||
                    event.nativeEvent.isComposing ||
                    event.keyCode === 229
                  )
                    return;
                  event.preventDefault();
                  if (!setupPrimary && !cannotSubmit) submit();
                }}
                rows={2}
                className="focus-ring studio-input generation-prompt block min-h-10 w-full resize-none rounded-lg bg-background px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted focus:border-primary"
              />
              {editSources.length > 0 && !previewShowsSources && (
                <div className="min-h-0 overflow-y-auto">
                  {isVisualThinking && <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-body-sm">
                    <span>{t("promptVision.selectedCount", { count: agentTextOnly ? 0 : selectedVisualPaths.length, total: uniqueSourcePaths.length })}</span>
                    <label className="flex min-h-8 cursor-pointer items-center gap-2 text-muted">
                      <input type="checkbox" role="switch" checked={agentTextOnly} onChange={(event) => onAgentTextOnlyChange?.(event.target.checked)} className="focus-ring h-4 w-4 accent-primary" />
                      {t("promptVision.textOnly")}
                    </label>
                  </div>}
                  <div className="mb-2 flex items-center gap-2 text-xs font-medium text-foreground">
                    <Wand2 size={14} className="text-primary" />
                    {t("generate.editingSources", {
                      count: editSources.length,
                    })}
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {editSources.map((source) => (
                      <SourceImageCard
                        key={source.id}
                        source={source}
                        isVisualThinking={isVisualThinking}
                        agentTextOnly={agentTextOnly}
                        selectedVisualPaths={selectedVisualPaths}
                        onToggleSelection={(path, checked) => {
                          if (onAgentVisualSourcePathsChange) {
                            onAgentVisualSourcePathsChange(
                              checked ? [...selectedVisualPaths, path] : selectedVisualPaths.filter((p) => p !== path)
                            );
                          }
                        }}
                        onRemove={() => onRemoveEditSource(source.id)}
                        t={t}
                      />
                    ))}
                  </div>
                </div>
              )}

              {isVisualThinking && <p className="my-2 text-body-sm leading-5 text-muted">{t(agentTextOnly ? "promptVision.textOnlyHint" : "promptVision.editReferencesKept")}</p>}
            </div>
            <div className="proof-composer-footer">
              <div className="proof-composer-options">
                <div className="proof-composer-tools">
                  <div className="proof-composer-modes flex items-center gap-1" data-second={composerMode === "deep-thinking"}>
                    <IconButton
                      icon={SendHorizontal}
                      label={t("generate.mode.direct")}
                      aria-pressed={composerMode === "direct"}
                      className={`focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors ${
                        composerMode === "direct"
                          ? "bg-surface text-primary shadow-button"
                          : "text-muted hover:text-foreground"
                      }`}
                      onClick={() => onComposerModeChange("direct")}
                    />
                    <IconButton
                      icon={BrainCircuit}
                      label={t("generate.mode.deepThinking")}
                      aria-pressed={composerMode === "deep-thinking"}
                      className={`focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors ${
                        composerMode === "deep-thinking"
                          ? "bg-surface text-primary shadow-button"
                          : "text-muted hover:text-foreground"
                      }`}
                      onClick={() => onComposerModeChange("deep-thinking")}
                    />
                  </div>
                  {showSourceEditing && (
                    <IconButton
                      icon={ImagePlus}
                      label={t("generate.uploadSource")}
                      onClick={onAddUploadedSources}
                      className="studio-control focus-ring inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium hover:studio-control-hover"
                    />
                  )}
                  {editSources.length > 0 && (
                    <IconButton
                      icon={ListX}
                      label={t("generate.clearSources")}
                      onClick={onClearEditSources}
                      className="studio-control-subtle focus-ring rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-subtle hover:text-foreground"
                    />
                  )}
                </div>
                {parameters}
                {agentConfigs.length > 1 && (
                  <select
                    ref={configSelectRef}
                    aria-label={t("generate.llm.selectLlm")}
                    value={requiresVisionConfig ? displayedMultimodalConfigId : displayedTextConfigId}
                    onChange={(event) => {
                      const id = event.target.value;
                      if (requiresVisionConfig) setSelectedMultimodalConfigId(id);
                      else setSelectedConfigId(id);
                      if (composerMode === "deep-thinking") onPromptAgentConfigChange?.(id, true);
                    }}
                    className="select-control studio-input focus-ring h-9 max-w-40 rounded-lg px-2 pr-7 text-xs"
                  >
                    <option value="" disabled>{t("generate.llm.selectLlm")}</option>
                    {agentConfigs.map((config) => (
                      <option key={config.id} value={config.id}>{config.name || t("generate.llm.untitled")}</option>
                    ))}
                  </select>
                )}

                {/* Optimize button */}
                <motion.button
                  type="button"
                  onClick={handleOptimize}
                  aria-busy={optimizeMutation.isPending}
                  aria-label={t("generate.llm.optimize")}
                  title={hasEditSources ? t("generate.llm.optimizeWithImages") : t("generate.llm.optimizeTitle")}
                  className="studio-icon-button studio-control-subtle focus-ring flex cursor-pointer items-center justify-center gap-1.5 rounded px-3 py-2 text-xs font-medium text-muted hover:bg-subtle hover:text-foreground"
                >
                  {optimizeMutation.isPending ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Sparkles size={14} />
                  )}
                </motion.button>

                {onConfigureProvider && !setupPrimary && <IconButton icon={Settings} label={t("generate.configureProvider")}
                  disabled={interactionDisabled || isPromptAgentRunning} onClick={onConfigureProvider} />}
              </div>
              <motion.button
                onClick={setupPrimary ? onConfigureProvider : submit}
                onPointerMove={({ currentTarget, pointerType, clientX, clientY }) => {
                  if (pointerType !== "mouse" || document.documentElement.dataset.reduceMotion === "true") return;
                  const box = currentTarget.getBoundingClientRect();
                  currentTarget.style.setProperty("--arrow-x", `${4 * ((clientX - box.left) / box.width - 0.5)}px`);
                  currentTarget.style.setProperty("--arrow-y", `${6 * ((clientY - box.top) / box.height - 0.5)}px`);
                }}
                onPointerLeave={({ currentTarget }) => {
                  currentTarget.style.removeProperty("--arrow-x");
                  currentTarget.style.removeProperty("--arrow-y");
                }}
                disabled={setupPrimary ? interactionDisabled || isPromptAgentRunning : cannotSubmit}
                aria-label={submitLabel}
                title={setupPrimary ? submitLabel : `${submitLabel} · ${t("studio.submitShortcut")}`}
                className="proof-generate-submit studio-control-primary focus-ring flex shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isGenerating || isPromptAgentRunning ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  setupPrimary ? <Settings size={16} aria-hidden /> : <ArrowUp size={16} aria-hidden />
                )}
                <span>{submitLabel}</span>
              </motion.button>
            </div>
            {validationError && (
              <p role="alert" className="px-1 text-xs text-error">
                {t(`generate.advanced.${validationError}`)}
              </p>
            )}

            {/* Inline optimize error */}
            {optimizeError && (
              <div role="alert" className="mt-2 rounded-[8px] border border-border-subtle bg-surface px-3 py-1.5 text-xs text-error">
                {optimizeError}
              </div>
            )}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showOptimizeModal && (
          <OptimizePromptModal
            open={showOptimizeModal}
            originalPrompt={optimizeOriginalPrompt}
            optimizedPrompt={optimizedPrompt}
            onUseOptimized={handleUseOptimized}
            onKeepOriginal={handleKeepOriginal}
            onOptimizedChange={setOptimizedPrompt}
          />
        )}
      </AnimatePresence>
    </>
  );
}
