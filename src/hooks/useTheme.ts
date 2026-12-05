import { useLayoutEffect, useSyncExternalStore } from "react";
import {
  DEFAULT_THEME_ID,
  getThemeCatalogEntry,
  resolveThemeId,
  type ThemeId,
} from "../lib/themes";

const STORAGE_KEY = "astro-theme";
const THEME_EVENT = "astro-theme-change";

function getStoredThemeId(): ThemeId {
  if (typeof window === "undefined") {
    return DEFAULT_THEME_ID;
  }

  return resolveThemeId(window.localStorage.getItem(STORAGE_KEY));
}

function applyThemeAppearance(themeId: ThemeId) {
  if (typeof document === "undefined") {
    return;
  }

  const root = document.documentElement;
  const theme = getThemeCatalogEntry(themeId);

  root.dataset.theme = theme.id;
  root.dataset.scheme = theme.appearance;
  root.classList.toggle("dark", theme.appearance === "dark");
}

function notifyThemeListeners() {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new CustomEvent(THEME_EVENT));
}

function persistTheme(themeId: ThemeId) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, themeId);
}

let transitionTimer: number | undefined;

function applyThemeSelection(themeId: ThemeId) {
  if (typeof document === "undefined" || typeof window === "undefined") return;

  const root = document.documentElement;
  window.clearTimeout(transitionTimer);
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("theme-transition");
    transitionTimer = window.setTimeout(() => root.classList.remove("theme-transition"), 180);
  } else {
    root.classList.remove("theme-transition");
  }
  applyThemeAppearance(themeId);
  persistTheme(themeId);
  notifyThemeListeners();
}

function subscribe(listener: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleThemeEvent = () => listener();
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      listener();
    }
  };

  window.addEventListener(THEME_EVENT, handleThemeEvent);
  window.addEventListener("storage", handleStorage);

  return () => {
    window.removeEventListener(THEME_EVENT, handleThemeEvent);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore(
    subscribe,
    getStoredThemeId,
    () => DEFAULT_THEME_ID,
  );

  useLayoutEffect(() => {
    applyThemeAppearance(theme);
    persistTheme(theme);
  }, [theme]);

  return { theme, setTheme: applyThemeSelection };
}
