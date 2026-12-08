import { useState } from "react";
import { Save, Sparkles, Zap, FlaskConical, Star } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import "./ParameterPresets.css";

export interface GenerationPreset {
  id: string;
  name: string;
  icon?: LucideIcon;
  description?: string;
  parameters: {
    model?: string;
    size?: string;
    quality?: string;
    imageCount?: number;
    [key: string]: unknown;
  };
}

interface ParameterPresetsProps {
  currentPreset?: string;
  onSelectPreset: (preset: GenerationPreset) => void;
  onSavePreset?: (name: string, description?: string) => void;
}

const BUILT_IN_PRESETS: GenerationPreset[] = [
  {
    id: "high-quality",
    name: "High Quality",
    icon: Sparkles,
    description: "Best quality, slower generation",
    parameters: {
      quality: "high",
      imageCount: 1,
    },
  },
  {
    id: "fast-preview",
    name: "Fast Preview",
    icon: Zap,
    description: "Quick results for iteration",
    parameters: {
      quality: "medium",
      imageCount: 4,
    },
  },
  {
    id: "experimental",
    name: "Experimental",
    icon: FlaskConical,
    description: "Try cutting-edge settings",
    parameters: {
      quality: "high",
      imageCount: 2,
    },
  },
];

export default function ParameterPresets({
  currentPreset,
  onSelectPreset,
  onSavePreset,
}: ParameterPresetsProps) {
  const [userPresets, setUserPresets] = useState<GenerationPreset[]>([]);
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [presetDescription, setPresetDescription] = useState("");

  const allPresets = [...BUILT_IN_PRESETS, ...userPresets];

  const handleSavePreset = () => {
    if (!presetName.trim()) return;

    const newPreset: GenerationPreset = {
      id: `custom-${Date.now()}`,
      name: presetName,
      icon: Star,
      description: presetDescription,
      parameters: {}, // Will be filled with current parameters
    };

    setUserPresets([...userPresets, newPreset]);
    onSavePreset?.(presetName, presetDescription);
    setShowSaveDialog(false);
    setPresetName("");
    setPresetDescription("");
  };

  return (
    <div className="parameter-presets">
      <div className="presets-header">
        <h3 className="presets-title">Presets</h3>
        <button
          type="button"
          onClick={() => setShowSaveDialog(true)}
          className="preset-save-btn focus-ring"
          aria-label="Save current settings as preset"
        >
          <Save size={14} />
          <span>Save</span>
        </button>
      </div>

      <div className="presets-grid">
        {allPresets.map((preset) => {
          const Icon = preset.icon || Sparkles;
          const isActive = currentPreset === preset.id;

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className={`preset-card focus-ring ${isActive ? "active" : ""}`}
              aria-pressed={isActive}
            >
              <div className="preset-icon">
                <Icon size={16} />
              </div>
              <div className="preset-content">
                <div className="preset-name">{preset.name}</div>
                {preset.description && (
                  <div className="preset-description">{preset.description}</div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Save Preset Dialog */}
      {showSaveDialog && (
        <div className="preset-dialog-overlay" onClick={() => setShowSaveDialog(false)}>
          <div className="preset-dialog" onClick={(e) => e.stopPropagation()}>
            <h4 className="preset-dialog-title">Save Preset</h4>

            <div className="preset-dialog-field">
              <label htmlFor="preset-name">Name</label>
              <input
                id="preset-name"
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="My Custom Preset"
                className="studio-input"
                autoFocus
              />
            </div>

            <div className="preset-dialog-field">
              <label htmlFor="preset-description">Description (optional)</label>
              <input
                id="preset-description"
                type="text"
                value={presetDescription}
                onChange={(e) => setPresetDescription(e.target.value)}
                placeholder="What makes this preset special?"
                className="studio-input"
              />
            </div>

            <div className="preset-dialog-actions">
              <button
                type="button"
                onClick={() => setShowSaveDialog(false)}
                className="studio-control"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSavePreset}
                disabled={!presetName.trim()}
                className="studio-control-primary"
              >
                Save Preset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
