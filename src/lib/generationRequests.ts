import { getImageModelCatalogEntry, supportsAdvancedImageOptions } from "./modelCatalog";
import type {
  GenerationParams,
  ImageAdvancedOptions,
  ImageInputFidelity,
  ImageModel,
  RetryGenerationRequest,
} from "../types";

export function modelSupportsEdit(model: ImageModel): boolean {
  return getImageModelCatalogEntry(model).supportsEdit;
}

function selectedValue<T>(
  value: T | undefined,
  choices: readonly T[] | undefined,
  fallback: T | undefined,
): T | undefined {
  if (value === undefined || !choices?.length) return undefined;
  return choices.includes(value) ? value : fallback;
}

export function buildGenerationParams(
  request: RetryGenerationRequest,
  editing = false,
): GenerationParams {
  const { parameterCapabilities: caps, parameterDefaults: defaults, protocol } =
    getImageModelCatalogEntry(request.model);
  const advanced = supportsAdvancedImageOptions(request.model);
  // Preset lists are intentionally narrower than the backend's historical
  // recipe contract. Never silently rewrite a stored recipe.
  const saved = Boolean(request.sourceGenerationId);
  const format = saved || (caps.outputFormats.includes(request.outputFormat) &&
    !(editing && request.outputFormat === "svg"))
    ? request.outputFormat : defaults.outputFormat;
  const background = saved ? request.background
    : caps.backgrounds.includes(request.background) &&
      (request.background !== "transparent" || ["png", "webp"].includes(format))
      ? request.background : defaults.background;
  const ratio = saved ? request.aspectRatio
    : selectedValue(request.aspectRatio, caps.aspectRatios, defaults.aspectRatio);
  const resolution = saved ? request.resolution
    : selectedValue(request.resolution, caps.resolutions, defaults.resolution);
  const params: GenerationParams = {
    ...(request.providerOverrideConfirmed ? { providerOverrideConfirmed: true } : {}),
    ...(request.providerProfileId ? { providerProfileId: request.providerProfileId } : {}),
    ...(request.sourceGenerationId ? { sourceGenerationId: request.sourceGenerationId } : {}),
    ...(advanced && request.advancedOptions
      ? { advancedOptions: normalizeAdvancedOptions(request.advancedOptions, format, editing) }
      : {}),
    ...((saved || protocol === "openai-images") && ["jpeg", "webp"].includes(format) &&
      request.outputCompression !== undefined && (saved || advanced || request.outputCompression !== 100)
      ? { outputCompression: request.outputCompression } : {}),
    prompt: request.prompt,
    model: request.model,
    size: request.size,
    ...(ratio !== undefined ? { aspectRatio: ratio } : {}),
    ...(resolution !== undefined ? { resolution } : {}),
    ...(saved || caps.qualities.length > 1 ? {
      quality: saved || caps.qualities.includes(request.quality) ? request.quality : defaults.quality,
    } : {}),
    ...(saved || caps.backgrounds.length > 1 ? { background } : {}),
    ...(saved || caps.outputFormats.length > 1 ? { outputFormat: format } : {}),
    ...(saved || caps.moderationLevels.length > 1 ? {
      moderation: saved || caps.moderationLevels.includes(request.moderation)
        ? request.moderation : defaults.moderation,
    } : {}),
    ...(caps.imageCounts.length > 0 ? {
      imageCount: saved ? request.imageCount : format === "svg" ? 1
        : caps.imageCounts.includes(request.imageCount) ? request.imageCount : defaults.imageCount,
    } : {}),
    conversationId: request.conversationId,
    projectId: request.projectId,
  };
  if (request.clientRequestId) params.clientRequestId = request.clientRequestId;
  return params;
}

export function buildEditParams(
  request: RetryGenerationRequest,
): GenerationParams & {
  sourceImagePaths: string[];
  inputFidelity?: ImageInputFidelity;
} {
  const { parameterCapabilities: caps, parameterDefaults: defaults } =
    getImageModelCatalogEntry(request.model);
  return {
    ...buildGenerationParams(request, true),
    sourceImagePaths: request.editSources.map((source) => source.path),
    ...(request.sourceGenerationId || caps.inputFidelityOptions.length > 1
      ? { inputFidelity: request.sourceGenerationId || caps.inputFidelityOptions.includes(request.inputFidelity)
        ? request.inputFidelity : defaults.inputFidelity }
      : {}),
  };
}

export function normalizeAdvancedOptions(
  options: ImageAdvancedOptions,
  format: string,
  editing: boolean,
): ImageAdvancedOptions {
  return {
    ...(options.complexity ? { complexity: options.complexity } : {}),
    ...(format === "gif"
      ? {
          ...(options.frameCount !== undefined
            ? { frameCount: options.frameCount }
            : {}),
          ...(options.frameDurationMs !== undefined
            ? { frameDurationMs: options.frameDurationMs }
            : {}),
        }
      : {}),
    ...(format === "svg" && options.svg?.model.trim()
      ? { svg: options.svg }
      : {}),
    ...(!["gif", "svg"].includes(format) && options.stream !== undefined
      ? {
          stream: options.stream,
          ...(options.stream && options.partialImages !== undefined
            ? { partialImages: options.partialImages }
            : {}),
        }
      : {}),
    ...(editing && options.markupPath
      ? { markupPath: options.markupPath }
      : {}),
    ...(editing && format !== "gif" && options.maskPath
      ? { maskPath: options.maskPath }
      : {}),
  };
}
