export type ThemeId = "pure-light" | "pure-black";

export interface ThemeDefinition {
  id: ThemeId;
  appearance: "light" | "dark";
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

export const THEME_CATALOG = [day, night] as const;

export function getThemeCatalogEntry(themeId: ThemeId) {
  return themeId === night.id ? night : day;
}

export function getThemeName(theme: ThemeDefinition, translate: (key: string) => string) {
  const translated = translate(theme.nameKey);
  return translated === theme.nameKey ? theme.name : translated;
}

// Older installations stored one of twelve palette IDs or a light/dark alias.
const darkPreferences = new Set(["pure-black", "dark", "ocean-depths", "forest-canopy", "tech-innovation", "midnight-galaxy"]);

export function resolveThemeId(value: string | null | undefined): ThemeId {
  return value && darkPreferences.has(value) ? "pure-black" : DEFAULT_THEME_ID;
}
