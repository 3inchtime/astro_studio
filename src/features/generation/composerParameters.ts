import { canSaveImageGeometry, getImageModelCatalogEntry } from "../../lib/modelCatalog";
import type { ImageAdvancedOptions, ImageModel, ModelParameterDefaults, PromptAgentMessage, RetryGenerationRequest } from "../../types";

export interface ComposerParameters extends ModelParameterDefaults {
  advancedOptions: ImageAdvancedOptions;
  outputCompression: number;
}

export function defaultParameters(model: ImageModel): ComposerParameters {
  return { ...getImageModelCatalogEntry(model).parameterDefaults, advancedOptions: {}, outputCompression: 100 };
}

export function parametersFromRequest(request: RetryGenerationRequest): ComposerParameters {
  const { size, quality, background, outputFormat, moderation, inputFidelity, imageCount, aspectRatio, resolution } = request;
  return {
    size, quality, background, outputFormat, moderation, inputFidelity, imageCount, aspectRatio, resolution,
    advancedOptions: request.advancedOptions ?? {},
    outputCompression: request.outputCompression ?? 100,
  };
}

function supported<T>(value: T, choices: readonly T[] | undefined, fallback: T): T {
  return choices?.includes(value) ? value : fallback;
}

export function reconcileParameters(draft: ComposerParameters, model: ImageModel): ComposerParameters {
  const catalog = getImageModelCatalogEntry(model);
  const { parameterDefaults: defaults, parameterCapabilities: options, supportsEdit, advancedOptions } = catalog;
  const aspectRatio = supported(draft.aspectRatio, options.aspectRatios, defaults.aspectRatio);
  const resolution = supported(draft.resolution, options.resolutions, defaults.resolution);
  return {
    ...draft,
    advancedOptions: advancedOptions ? draft.advancedOptions : {},
    outputCompression: advancedOptions ? draft.outputCompression : 100,
    aspectRatio,
    resolution: canSaveImageGeometry(catalog, aspectRatio, resolution) ? resolution : defaults.resolution,
    size: advancedOptions ? draft.size : supported(draft.size, options.sizes, defaults.size),
    quality: supported(draft.quality, options.qualities, defaults.quality),
    background: supported(draft.background, options.backgrounds, defaults.background),
    outputFormat: supported(draft.outputFormat, options.outputFormats, defaults.outputFormat),
    moderation: supported(draft.moderation, options.moderationLevels, defaults.moderation),
    imageCount: supported(draft.imageCount, options.imageCounts, defaults.imageCount),
    inputFidelity: supported(draft.inputFidelity, supportsEdit ? options.inputFidelityOptions : undefined, defaults.inputFidelity),
  };
}

export function applyAgentSuggestions(
  request: RetryGenerationRequest,
  prompt: string,
  suggested: PromptAgentMessage["suggested_params"],
): RetryGenerationRequest {
  const model = suggested.model ?? request.model;
  const defaults = model === request.model ? parametersFromRequest(request) : defaultParameters(model);
  if (request.sourceGenerationId && model === request.model && ![
    suggested.size, suggested.quality, suggested.background, suggested.output_format,
    suggested.moderation, suggested.image_count,
  ].some(value => value !== undefined)) return { ...request, prompt };
  const resolved = reconcileParameters({
    ...defaults,
    size: suggested.size ?? defaults.size,
    quality: suggested.quality ?? defaults.quality,
    background: suggested.background ?? defaults.background,
    outputFormat: suggested.output_format ?? defaults.outputFormat,
    moderation: suggested.moderation ?? defaults.moderation,
    imageCount: suggested.image_count ?? defaults.imageCount,
  }, model);
  return { ...request, ...resolved, model, prompt };
}
