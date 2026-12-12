import { IconButton } from "../common/IconButton";
import CanvasFramePreset from "./CanvasFramePreset";
import { Frame, RotateCw, Loader2, Settings2, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toAssetUrl } from "../../lib/api";
import ImageAdvancedControls from "../generate/ImageAdvancedControls";
import {
  getImageModelCatalogEntry,
  supportsAdvancedImageOptions,
} from "../../lib/modelCatalog";
import type { GenerationParams } from "../../types";
import type { CanvasFrame, ImageModel } from "../../types";

interface CanvasGenerationPanelProps {
  partialPreview?: string;
  parameters?: GenerationParams;
  onParametersChange?: (value: GenerationParams) => void;
  prompt: string;
  imageModel: ImageModel;
  frame: CanvasFrame | null;
  disabled: boolean;
  isGenerating: boolean;
  environmentHint?: string | null;
  error?: string | null;
  results?: string[];
  onRetry?: () => void;
  onFrameAspectChange?: (aspect: string) => void;
  onFrameFromSelection?: () => void;
  onPromptChange: (value: string) => void;
  onGenerate: () => void;
}

export default function CanvasGenerationPanel({
  parameters,
  onParametersChange,
  partialPreview,
  prompt,
  imageModel,
  frame,
  disabled,
  isGenerating,
  environmentHint,
  onPromptChange,
  onGenerate,
  error,
  results,
  onRetry,
  onFrameAspectChange,
  onFrameFromSelection,
}: CanvasGenerationPanelProps) {
  const { t } = useTranslation();
  const model = getImageModelCatalogEntry(imageModel);
  const caps = model.parameterCapabilities;
  const editFormats = caps.outputFormats.filter(format => format !== "svg");

  return (
    <section className="bg-surface">
      <div className="flex flex-col gap-3 p-3">
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="shrink-0 text-muted">{t("generate.modelLabel")}</span>
          <span className="truncate font-medium" title={imageModel}>{model.label}</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-[12px] border border-border-subtle bg-surface/80 px-3 py-2">
            <div className="text-xs text-muted">
              {t("canvas.frameAspect")}
            </div>
            <div className="mt-1 text-sm font-medium text-foreground">
              {onFrameAspectChange ? (
                <CanvasFramePreset aspect={frame?.aspect} label={t("canvas.framePreset")} onChange={onFrameAspectChange} />
              ) : (
                (frame?.aspect ?? "--")
              )}
            </div>
          </div>
          <div className="rounded-[12px] border border-border-subtle bg-surface/80 px-3 py-2">
            <div className="text-xs text-muted">
              {t("generate.sizeLabel")}
            </div>
            <div className="mt-1 flex min-h-9 items-center text-xs font-medium tabular-nums text-foreground">
              {frame
                ? `${Math.round(frame.width)} × ${Math.round(frame.height)}`
                : "--"}
            </div>
          </div>
        </div>

        {onFrameFromSelection ? (
          <IconButton
            icon={Frame}
            label={t("canvas.frameFromSelection")}
            className="studio-control-secondary rounded-lg p-2 text-xs"
            onClick={onFrameFromSelection}
          />
        ) : null}
        <label
          htmlFor="canvas-generation-prompt"
          className="text-xs font-medium text-foreground"
        >
          {t("canvas.promptLabel")}
        </label>
        <textarea
          id="canvas-generation-prompt"
          value={prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          placeholder={t("canvas.promptPlaceholder")}
          className="studio-input -mt-2 min-h-[144px] [@media(max-height:680px)]:min-h-24 w-full resize-y rounded-xl px-4 py-3 text-sm leading-[1.65]"
        />

        {supportsAdvancedImageOptions(imageModel) && parameters && onParametersChange && (
          <details className="canvas-generation-options">
            <summary className="focus-ring flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-2 text-xs font-medium hover:bg-subtle">
              <Settings2 size={16} aria-hidden="true" />
              <span className="min-w-0 flex-1">{t("studio.advancedSettings")}</span>
              <span className="shrink-0 text-muted">
                {(parameters.outputFormat ?? "png").toUpperCase()} × {parameters.imageCount ?? 1}
              </span>
            </summary>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">
                {t("generate.formatLabel")}
                <select
                  className="studio-input mt-1 w-full rounded-lg p-2"
                  value={parameters.outputFormat && editFormats.some(format => format === parameters.outputFormat)
                    ? parameters.outputFormat : editFormats[0]}
                  disabled={editFormats.length <= 1}
                  onChange={(e) =>
                    onParametersChange({
                      ...parameters,
                      outputFormat: e.target
                        .value as GenerationParams["outputFormat"],
                      ...(e.target.value === "gif"
                        ? {
                            size: "auto",
                            background: "auto",
                            advancedOptions: {
                              ...parameters.advancedOptions,
                              maskPath: undefined,
                            },
                          }
                        : {}),
                    })
                  }
                >
                  {editFormats.map((format) => (
                    <option key={format} value={format}>
                      {format.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-muted">
                {t("generate.qualityLabel")}
                <select
                  className="studio-input mt-1 w-full rounded-lg p-2"
                  value={parameters.quality ?? "auto"}
                  disabled={caps.qualities.length <= 1}
                  onChange={(e) =>
                    onParametersChange({
                      ...parameters,
                      quality: e.target.value as GenerationParams["quality"],
                    })
                  }
                >
                  {caps.qualities.map((quality) => (
                    <option key={quality} value={quality}>
                      {t(`generate.quality.${quality}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-muted">
                {t("generate.countLabel")}
                <select
                  className="studio-input mt-1 w-full rounded-lg p-2"
                  value={parameters.imageCount ?? 1}
                  disabled={caps.imageCounts.length <= 1}
                  onChange={(e) =>
                    onParametersChange({
                      ...parameters,
                      imageCount: Number(e.target.value),
                    })
                  }
                >
                  {caps.imageCounts.map(count => (
                    <option key={count} value={count}>{count}</option>
                  ))}
                </select>
              </label>
            </div>
            <ImageAdvancedControls
              embedded
              value={parameters.advancedOptions ?? {}}
              onChange={(advancedOptions) =>
                onParametersChange({ ...parameters, advancedOptions })
              }
              format={parameters.outputFormat ?? "png"}
              editing
              size={parameters.size ?? "auto"}
              onSizeChange={(size) =>
                onParametersChange({ ...parameters, size })
              }
              compression={parameters.outputCompression}
              onCompressionChange={(outputCompression) =>
                onParametersChange({ ...parameters, outputCompression })
              }
            />
            {parameters.outputFormat === "gif" && (
              <p className="text-xs text-muted">
                {t("generate.advanced.canvasStillHint")}
              </p>
            )}
          </details>
        )}
        <button
          type="button"
          onClick={onGenerate}
          disabled={disabled || !prompt.trim()}
          aria-describedby={!prompt.trim() ? "canvas-prompt-required" : undefined}
          aria-busy={isGenerating}
          className="studio-control-primary focus-ring inline-flex items-center justify-center gap-2 h-9 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50" title={t(isGenerating ? "canvas.generating" : "canvas.generate")} aria-label={t(isGenerating ? "canvas.generating" : "canvas.generate")}
        >{isGenerating ? (
            <Loader2
              aria-hidden="true"
              className="animate-spin"
              size={15}
              strokeWidth={1.8}
            />
          ) : (
            <Sparkles size={15} strokeWidth={1.8} />
          )}
          {t(isGenerating ? "canvas.generating" : "canvas.generate")}
        </button>
        {!prompt.trim() && <p id="canvas-prompt-required" className="text-xs text-muted">{t("canvas.promptRequired")}</p>}
        {isGenerating && <span className="sr-only" role="status" aria-label={t("canvas.generating")}>{t("canvas.generating")}</span>}

        {error ? (
          <div role="alert" className="text-xs text-red-600">
            <p>
              {t("canvas.generationError")}: {error}
            </p>
            {onRetry ? (
              <IconButton
                icon={RotateCw}
                label={t("canvas.generationRetry")}
                onClick={onRetry}
                disabled={isGenerating}
                className="mt-2 rounded-lg border border-border-subtle px-3 py-2"
              />
            ) : null}
          </div>
        ) : null}
        {partialPreview && (
          <img
            src={partialPreview}
            alt={t("generate.advanced.partialImages")}
            className="w-full rounded-lg object-contain"
          />
        )}
        {results?.length ? (
          <div
            aria-label={t("canvas.generationResults")}
            className="grid grid-cols-2 gap-2"
          >
            {results.map((path, index) => (
              <img
                key={`${path}-${index}`}
                src={toAssetUrl(path)}
                alt={`${t("canvas.generationResults")} ${index + 1}`}
                className="aspect-square w-full rounded-lg object-contain"
              />
            ))}
          </div>
        ) : null}
        <div className="rounded-[12px] border border-border-subtle bg-surface/75 px-4 py-3 text-xs leading-6 text-muted">
          {environmentHint ?? t("canvas.generationEmpty")}
        </div>
      </div>
    </section>
  );
}
