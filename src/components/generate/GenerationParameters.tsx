import { SlidersHorizontal, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  canSaveImageGeometry,
  getImageModelCatalogEntry,
  supportsAdvancedImageOptions,
} from "../../lib/modelCatalog";
import type {
  ImageBackground,
  ImageInputFidelity,
  ImageModeration,
  ImageOutputFormat,
  ImageQuality,
  ImageSize,
} from "../../types";
import type { GenerationComposerProps } from "./GenerationComposer";
import ConfiguredModelPicker from "./ConfiguredModelPicker";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ImageAdvancedControls from "./ImageAdvancedControls";
import { createPortal } from "react-dom";
import CustomSelect from "../common/CustomSelect";

const outputFormatOptions: ImageOutputFormat[] = [
  "png",
  "jpeg",
  "webp",
  "svg",
  "gif",
];
const backgroundOptions: ImageBackground[] = ["auto", "opaque", "transparent"];
const moderationOptions: ImageModeration[] = ["auto", "low"];
const inputFidelityOptions: ImageInputFidelity[] = ["high", "low"];

type Props = Pick<
  GenerationComposerProps,
  | "advancedOptions"
  | "onAdvancedOptionsChange"
  | "outputCompression"
  | "onOutputCompressionChange"
  | "interactionDisabled"
  | "onConfigureProvider"
  | "providerName"
  | "imageModel"
  | "size"
  | "aspectRatio"
  | "resolution"
  | "onSizeChange"
  | "onAspectRatioChange"
  | "onResolutionChange"
  | "quality"
  | "background"
  | "outputFormat"
  | "moderation"
  | "inputFidelity"
  | "imageCount"
  | "editSources"
  | "onModelChange"
  | "onQualityChange"
  | "onBackgroundChange"
  | "onOutputFormatChange"
  | "onModerationChange"
  | "onInputFidelityChange"
  | "onImageCountChange"
>;

export default function GenerationParameters({
  advancedOptions = {},
  onAdvancedOptionsChange,
  outputCompression,
  onOutputCompressionChange,
  interactionDisabled,
  onConfigureProvider,
  providerName,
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
  onModelChange,
  onQualityChange,
  onBackgroundChange,
  onOutputFormatChange,
  onModerationChange,
  onInputFidelityChange,
  onImageCountChange,
}: Props) {
  const { t } = useTranslation();
  const advanced = useRef<HTMLDetailsElement>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});
  useLayoutEffect(() => {
    if (advancedOpen) panelRef.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus();
  }, [advancedOpen]);
  const closeAdvanced = () => {
    if (!advanced.current) return;
    advanced.current.open = false;
    advanced.current.querySelector("summary")?.focus();
  };
  useEffect(() => {
    const close = (event: PointerEvent | FocusEvent | KeyboardEvent) => {
      const details = advanced.current;
      if (!details?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape" || event.isComposing ||
          panelRef.current?.querySelector('[aria-haspopup="listbox"][aria-expanded="true"]')) return;
        closeAdvanced();
      } else if (event.target instanceof Element && !details.contains(event.target) &&
        !panelRef.current?.contains(event.target) && !event.target.closest("[data-select-popup]")) {
        details.open = false;
      }
    };
    const resize = () => { if (advanced.current) advanced.current.open = false; };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", close);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("resize", resize);
    };
  }, []);
  const hasEditSources = editSources.length > 0;
  // ── Model catalog ───────────────────────────────────────────────────────────
  const modelCatalogEntry = getImageModelCatalogEntry(imageModel);
  const { parameterCapabilities } = modelCatalogEntry;
  const allowedAspectRatios = parameterCapabilities.aspectRatios?.filter(
    (ratio) => canSaveImageGeometry(modelCatalogEntry, ratio, resolution),
  );
  const allowedResolutions = parameterCapabilities.resolutions?.filter(
    (tier) => canSaveImageGeometry(modelCatalogEntry, aspectRatio, tier),
  );
  // GIF pixel budgets depend on frames and count; raster presets are not GIF presets.
  const gif = outputFormat === "gif";
  const sizeChoices = gif ? (["auto"] as const) : parameterCapabilities.sizes;
  const showStandardCompression = modelCatalogEntry.protocol === "openai-images" &&
    !modelCatalogEntry.advancedOptions && ["jpeg", "webp"].includes(outputFormat) &&
    parameterCapabilities.outputFormats.includes(outputFormat);
  const showQuality = parameterCapabilities.qualities.length > 1;
  const showBackground = parameterCapabilities.backgrounds.length > 1;
  const allowedCounts = outputFormat === "svg"
    ? parameterCapabilities.imageCounts.filter(count => count === 1)
    : parameterCapabilities.imageCounts;
  const showOutputFormat = parameterCapabilities.outputFormats.length > 1;
  const showModeration = parameterCapabilities.moderationLevels.length > 1;
  const showSourceEditing = modelCatalogEntry.supportsEdit;
  const showInputFidelity =
    showSourceEditing &&
    editSources.length > 0 &&
    parameterCapabilities.inputFidelityOptions.length > 1;
  const hasAdvancedSettings =
    showQuality ||
    showBackground ||
    showOutputFormat ||
    showModeration ||
    showInputFidelity ||
    supportsAdvancedImageOptions(imageModel);
  const providerLabel = providerName || ((
      {
        google: "Google",
        openai: "OpenAI",
      } as Record<string, string>
    )[modelCatalogEntry.provider] ?? modelCatalogEntry.provider);
  const modelModule = (
    <>
      <ConfiguredModelPicker
        label={t("generate.modelLabel")}
        value={imageModel}
        editing={hasEditSources}
        disabled={interactionDisabled}
        onChange={onModelChange}
        configurationActionElsewhere={!!onConfigureProvider}
      />
      <dl className="proof-provider sr-only">
        <dt>{t("studio.imageProvider", { defaultValue: "Image provider" })}</dt>
        <dd>{providerLabel}</dd>
      </dl>
    </>
  );
  const advancedPanel = (
    <div ref={panelRef} className="composer-advanced-panel" style={panelStyle}>
            <div className="composer-advanced-heading">
              <span>{t("studio.advancedSettings", { defaultValue: "Advanced settings" })}</span>
              <button type="button" aria-label={t("studio.closeParameters")} onClick={closeAdvanced}
                className="studio-control-subtle focus-ring grid size-8 place-items-center rounded-lg">
                <X size={16} aria-hidden />
              </button>
            </div>
            <div className="composer-advanced-body">
              <div className="composer-advanced-fields">
                {showQuality && (
                  <SelectField
                    label={t("generate.qualityLabel")}
                    value={quality}
                    onChange={(value) => onQualityChange(value as ImageQuality)}
                    options={parameterCapabilities.qualities.map((value) => ({
                      value,
                      label: t(`generate.quality.${value}`),
                    }))}
                  />
                )}
                {showBackground && (
                  <SelectField
                    label={t("generate.backgroundLabel")}
                    value={background}
                    onChange={(value) =>
                      onBackgroundChange(value as ImageBackground)
                    }
                    options={backgroundOptions
                      .filter((value) =>
                        parameterCapabilities.backgrounds.includes(value),
                      )
                      .map((value) => ({
                        value,
                        label: t(`generate.background.${value}`),
                        disabled:
                          !["png", "webp"].includes(outputFormat) &&
                          value === "transparent",
                      }))}
                  />
                )}
                {showOutputFormat && (
                  <SelectField
                    label={t("generate.formatLabel")}
                    value={outputFormat}
                    onChange={(value) =>
                      onOutputFormatChange(value as ImageOutputFormat)
                    }
                    options={outputFormatOptions
                      .filter(
                        (value) =>
                          parameterCapabilities.outputFormats.includes(value) &&
                          !(hasEditSources && value === "svg"),
                      )
                      .map((value) => ({
                        value,
                        label: t(`generate.format.${value}`),
                        disabled:
                          background === "transparent" &&
                          !["png", "webp"].includes(value),
                      }))}
                  />
                )}
                {showModeration && (
                  <SelectField
                    label={t("generate.moderationLabel")}
                    value={moderation}
                    onChange={(value) =>
                      onModerationChange(value as ImageModeration)
                    }
                    options={moderationOptions
                      .filter((value) =>
                        parameterCapabilities.moderationLevels.includes(value),
                      )
                      .map((value) => ({
                        value,
                        label: t(`generate.moderation.${value}`),
                      }))}
                  />
                )}
                {showStandardCompression && onOutputCompressionChange && (
                  <label className="text-xs text-muted">
                    {t("generate.advanced.compression")}
                    <input type="number" min={0} max={100} step={1}
                      className="studio-input focus-ring mt-1 w-full rounded-lg px-3 py-2 text-sm"
                      value={outputCompression ?? 100}
                      onChange={event => onOutputCompressionChange(Number(event.target.value))} />
                  </label>
                )}
                {showInputFidelity && (
                  <SelectField
                    label={t("generate.inputFidelityLabel")}
                    value={inputFidelity}
                    onChange={(value) =>
                      onInputFidelityChange(value as ImageInputFidelity)
                    }
                    options={inputFidelityOptions
                      .filter((value) =>
                        parameterCapabilities.inputFidelityOptions.includes(
                          value,
                        ),
                      )
                      .map((value) => ({
                        value,
                        label: t(`generate.inputFidelity.${value}`),
                      }))}
                  />
                )}
              </div>
              {supportsAdvancedImageOptions(imageModel) && onAdvancedOptionsChange && (
                <ImageAdvancedControls
                  embedded
                  value={advancedOptions}
                  onChange={onAdvancedOptionsChange}
                  format={outputFormat}
                  editing={hasEditSources}
                  size={size}
                  onSizeChange={onSizeChange}
                  compression={outputCompression}
                  onCompressionChange={onOutputCompressionChange}
                />
              )}
            </div>
          </div>
  );
  const outputModule = (
    <>
      <div
        data-testid="generation-parameter-row"
        className="composer-output-choices"
      >
        <h3 className="sr-only">
          {t("studio.parameters.output", { defaultValue: "Output" })}
        </h3>
        {parameterCapabilities.sizes.length > 1 &&
          !parameterCapabilities.aspectRatios && (
            <SelectField
              label={t("generate.sizeLabel")}
              showCaption
              value={
                sizeChoices.some(choice => choice === size) ? size : "custom"
              }
              onChange={(value) =>
                value !== "custom" && onSizeChange?.(value as ImageSize)
              }
              options={[
                ...sizeChoices.map((value) => ({
                  value,
                  label: value === "auto" ? t("generate.quality.auto")
                    : parameterCapabilities.experimentalSizes?.includes(value)
                      ? `${value} · ${t("modelPicker.experimental", { defaultValue: "Experimental" })}` : value,
                })),
                ...(!sizeChoices.some(choice => choice === size)
                  ? [{ value: "custom", label: size, disabled: true }]
                  : []),
              ]}
            />
          )}
        {parameterCapabilities.aspectRatios && (
          <SelectField
            label={t("generate.aspectRatioLabel")}
            showCaption
            value={aspectRatio ?? "1:1"}
            onChange={(value) => onAspectRatioChange?.(value)}
            options={geometryChoices(allowedAspectRatios, aspectRatio)}
          />
        )}
        {parameterCapabilities.resolutions && (
          <SelectField
            label={t("generate.resolutionLabel")}
            showCaption
            value={resolution ?? parameterCapabilities.resolutions[0]}
            onChange={(value) => onResolutionChange?.(value)}
            options={geometryChoices(allowedResolutions, resolution)}
          />
        )}
        {!canSaveImageGeometry(modelCatalogEntry, aspectRatio, resolution) && (
          <p role="status" className="text-xs text-muted">{t("generate.localSaveGeometryLimit")}</p>
        )}
        {allowedCounts.length > 0 && (
          <SelectField
            label={t("generate.countLabel")}
            showCaption
            value={String(imageCount)}
            onChange={(value) => onImageCountChange(Number(value))}
            options={[
              ...allowedCounts.map((value) => ({
                value: String(value),
                label: t("generate.countValue", { count: value }),
              })),
              ...(outputFormat !== "svg" && !allowedCounts.includes(imageCount)
                ? [{ value: String(imageCount), label: String(imageCount), disabled: true }]
                : []),
            ]}
          />
        )}
      </div>
      {hasAdvancedSettings && (
        <details ref={advanced} className="composer-advanced group" onToggle={event => {
          setAdvancedOpen(event.currentTarget.open);
          if (!event.currentTarget.open) return;
          const summary = event.currentTarget.querySelector("summary");
          if (!summary) return;
          const rect = summary.getBoundingClientRect();
          const width = Math.min(416, window.innerWidth - 24);
          const prompt = summary.closest(".proof-composer")?.querySelector("textarea");
          const upperAnchor = Math.min(rect.top, prompt?.getBoundingClientRect().top ?? rect.top);
          const above = upperAnchor - 20;
          const below = window.innerHeight - rect.bottom - 20;
          const opensUp = above >= Math.min(280, below);
          // Right-align panel to button to avoid covering input area
          const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
          setPanelStyle({
            width,
            left,
            right: 'auto',
            maxHeight: Math.min(310, Math.max(0, opensUp ? above : below)),
            ...(opensUp ? { bottom: window.innerHeight - upperAnchor + 8 } : { top: rect.bottom + 8 }),
          });
        }}>
          <summary
            aria-label={t("studio.advancedSettings", { defaultValue: "Advanced settings" })}
            title={t("studio.advancedSettings", { defaultValue: "Advanced settings" })}
            className="proof-advanced-toggle focus-ring flex cursor-pointer list-none items-center gap-2 rounded-lg [&::-webkit-details-marker]:hidden"
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>{t("studio.advancedSettings", { defaultValue: "Advanced settings" })}</span>
          </summary>
          {advancedOpen ? createPortal(advancedPanel, document.body) : advancedPanel}
        </details>
      )}
    </>
  );
  return (
    <div className="proof-parameters composer-parameters min-w-0">
      <div
        role="toolbar"
        data-variant="composer"
        aria-label={t("generate.parametersLabel")}
        className="composer-parameter-choices w-full"
      >
        {modelModule}{outputModule}
      </div>
    </div>
  );
}

function geometryChoices(allowed: readonly string[] | undefined, current: string | undefined) {
  return [
    ...(allowed ?? []).map(value => ({ value, label: value })),
    ...(current && !allowed?.includes(current) ? [{ value: current, label: current, disabled: true }] : []),
  ];
}

interface SelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  showCaption?: boolean;
  options: Array<{ value: string; label: string; disabled?: boolean }>;
}

function SelectField({ label, value, onChange, options, showCaption }: SelectFieldProps) {
  return (
    <div data-caption={showCaption || undefined} className="composer-parameter-field flex min-w-0 flex-col gap-1.5">
      <CustomSelect
        label={label}
        value={options.some(option => option.value === value) ? value : options[0]?.value ?? ""}
        options={options}
        onChange={onChange}
        disabled={options.length <= 1 || options.every(option => option.disabled)}
        size="sm"
        className="w-full"
      />
    </div>
  );
}
