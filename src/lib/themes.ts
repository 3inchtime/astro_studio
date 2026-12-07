export type ThemeId = "pure-light" | "pure-black" | "system";

export interface ThemeDefinition {
  id: ThemeId;
  appearance: "light" | "dark" | "system";
  nameKey: string;
  name: string;
}

export const DEFAULT_THEME_ID: ThemeId = "pure-light";

const day: ThemeDefinition = {
  id: "pure-light",
  appearance: "light",
  nameKey: "themes.pure-light.name",
  name: "Day mode",
};

const night: ThemeDefinition = {
  id: "pure-black",
  appearance: "dark",
  nameKey: "themes.pure-black.name",
  name: "Night mode",
};

const system: ThemeDefinition = {
  id: "system",
  appearance: "system",
  nameKey: "themes.system.name",
  name: "System",
};

export const THEME_CATALOG = [day, night, system] as const;

export const ACCENT_COLORS = {
  lime: "#D8FC63", teal: "#54C7B5", blue: "#9EBFF2",
  purple: "#BA9CF0", fuchsia: "#F480BC", amber: "#F3BC58",
} as const;
export type AccentId = keyof typeof ACCENT_COLORS;
export const accentIds = Object.keys(ACCENT_COLORS) as AccentId[];

export function getThemeCatalogEntry(themeId: ThemeId) {
  return THEME_CATALOG.find(entry => entry.id === themeId) ?? day;
}

export function getThemeName(theme: ThemeDefinition, translate: (key: string) => string) {
  const translated = translate(theme.nameKey);
  return translated === theme.nameKey ? theme.name : translated;
}

// Older installations stored one of twelve palette IDs or a light/dark alias.
const darkPreferences = new Set(["pure-black", "dark", "ocean-depths", "forest-canopy", "tech-innovation", "midnight-galaxy"]);

export function resolveThemeId(value: string | null | undefined): ThemeId {
  if (value === "system") return value;
  return value && darkPreferences.has(value) ? "pure-black" : DEFAULT_THEME_ID;
}
