import { useState } from "react";
import ParameterPresets, { type GenerationPreset } from "./ParameterPresets";
import type { ImageQuality, ImageSize, ImageModel } from "../../types";

/**
 * Example: How to integrate ParameterPresets into your parameter panel
 *
 * This component shows how to:
 * 1. Manage preset state
 * 2. Apply presets to current parameters
 * 3. Save custom presets
 * 4. Persist presets to localStorage
 */

interface GenerationParams {
  quality: ImageQuality;
  size: ImageSize;
  model: ImageModel;
  imageCount: number;
  // Add other parameters as needed
}

export default function ParameterPresetsExample() {
  // Current generation parameters
  const [params, setParams] = useState<GenerationParams>({
    quality: "high",
    size: "1024x1024",
    model: "gpt-image-2.6-flare",
    imageCount: 1,
  });

  const [currentPresetId, setCurrentPresetId] = useState<string>();

  // Apply a preset to current parameters
  const handleSelectPreset = (preset: GenerationPreset) => {
    // Apply preset parameters to current state
    if (preset.parameters.quality) {
      setParams((current) => ({
        ...current,
        quality: preset.parameters.quality as ImageQuality,
      }));
    }
    if (preset.parameters.size) {
      setParams((current) => ({
        ...current,
        size: preset.parameters.size as ImageSize,
      }));
    }
    if (preset.parameters.imageCount) {
      setParams((current) => ({
        ...current,
        imageCount: preset.parameters.imageCount as number,
      }));
    }

    setCurrentPresetId(preset.id);
  };

  // Save current parameters as a custom preset
  const handleSavePreset = (name: string, description?: string) => {
    console.log("Saving preset:", name, description);
    console.log("Current params:", params);
    // In a real implementation, you would:
    // 1. Create a new preset with current params
    // 2. Save to localStorage or backend
    // 3. Update the preset list
  };

  return (
    <div className="parameter-presets-container space-y-4">
      {/* Parameter Presets */}
      <ParameterPresets
        currentPreset={currentPresetId}
        onSelectPreset={handleSelectPreset}
        onSavePreset={handleSavePreset}
      />

      {/* Current Parameters Display (for demo) */}
      <div className="mt-4 rounded-lg border border-border bg-surface p-4">
        <h3 className="mb-2 text-sm font-semibold">Current Parameters</h3>
        <dl className="space-y-1 text-xs">
          <div className="flex justify-between">
            <dt className="text-muted">Quality:</dt>
            <dd className="font-medium">{params.quality}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Size:</dt>
            <dd className="font-medium">{params.size}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Model:</dt>
            <dd className="font-medium">{params.model}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Count:</dt>
            <dd className="font-medium">{params.imageCount}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
