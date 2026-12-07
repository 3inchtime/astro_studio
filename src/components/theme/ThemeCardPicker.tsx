import { Check, Monitor, MoonStar, Sun } from "lucide-react";
import { THEME_CATALOG, getThemeName, type ThemeId } from "../../lib/themes";

interface ThemeCardPickerProps {
  selectedThemeId: ThemeId;
  t: (key: string, options?: { name: string }) => string;
  onSelect: (themeId: ThemeId) => void;
}

const icons = { light: Sun, dark: MoonStar, system: Monitor };

export function ThemeCardPicker({ selectedThemeId, t, onSelect }: ThemeCardPickerProps) {
  return (
    <div className="settings-appearance" role="group" aria-label={t("settings.theme")}>
      {THEME_CATALOG.map(theme => {
        const Icon = icons[theme.appearance];
        const name = getThemeName(theme, t);
        const label = t("theme.select", { name });
        return <button type="button" key={theme.id} title={label} aria-label={label}
          className="focus-ring" aria-pressed={selectedThemeId === theme.id} onClick={() => onSelect(theme.id)}>
          <span className="appearance-sample" data-mode={theme.appearance}><Icon size={23} aria-hidden="true" /></span>
          <span className="appearance-name">{name}{selectedThemeId === theme.id && <Check size={16} aria-hidden="true" />}</span>
        </button>;
      })}
    </div>
  );
}
