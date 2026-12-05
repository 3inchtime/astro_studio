import { Moon, Sun } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { THEME_CATALOG, getThemeName, type ThemeId } from "../../lib/themes";

interface ThemeCardPickerProps {
  selectedThemeId: ThemeId;
  t: (key: string, options?: { name: string }) => string;
  onSelect: (themeId: ThemeId) => void;
}

export function ThemeCardPicker({ selectedThemeId, t, onSelect }: ThemeCardPickerProps) {
  return (
    <div className="settings-appearance" role="group" aria-label={t("settings.theme")}>
      {THEME_CATALOG.map((theme) => {
        const name = getThemeName(theme, t);
        const Icon = theme.appearance === "dark" ? Moon : Sun;
        return (
          <IconButton
            icon={Icon}
            label={t("theme.select", { name })}
            key={theme.id}
            className="focus-ring"
            aria-pressed={selectedThemeId === theme.id}
            onClick={() => onSelect(theme.id)}
          />
        );
      })}
    </div>
  );
}
