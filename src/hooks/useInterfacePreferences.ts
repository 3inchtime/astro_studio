import { useSyncExternalStore } from "react";
import { ACCENT_COLORS, resolveThemeId, type AccentId, type ThemeId } from "../lib/themes";

const keys = {
  theme: "astro-theme",
  accent: "astro-accent",
  motion: "astro-reduce-motion",
  hover: "astro-hover-preview",
} as const;
const changeEvent = "astro-interface-change";
const darkQuery = "(prefers-color-scheme: dark)";
const motionQuery = "(prefers-reduced-motion: reduce)";
const sessionValues = new Map<string, string>();

function read(key: string) {
  if (sessionValues.has(key)) return sessionValues.get(key);
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function save(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    sessionValues.delete(key);
  } catch {
    sessionValues.set(key, value);
  }
  window.dispatchEvent(new Event(changeEvent));
}

function readPreferences() {
  const theme = resolveThemeId(read(keys.theme));
  const storedAccent = read(keys.accent);
  const accent: AccentId = storedAccent && Object.prototype.hasOwnProperty.call(ACCENT_COLORS, storedAccent) ? storedAccent as AccentId : "lime";
  const dark = theme === "pure-black" || (theme === "system" && window.matchMedia(darkQuery).matches);
  const motionPreference = read(keys.motion) === "true";
  const systemReduceMotion = window.matchMedia(motionQuery).matches;
  return {
    theme, accent, dark, motionPreference, systemReduceMotion,
    reduceMotion: motionPreference || systemReduceMotion,
    hoverPreview: read(keys.hover) !== "false",
  };
}

type Preferences = ReturnType<typeof readPreferences>;
let cached: Preferences;
function snapshot() {
  const next = readPreferences();
  if (!cached || (Object.keys(next) as (keyof Preferences)[]).some(key => next[key] !== cached[key])) cached = next;
  return cached;
}

function subscribe(notify: () => void) {
  const media = [window.matchMedia(darkQuery), window.matchMedia(motionQuery)];
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || Object.values(keys).some(key => key === event.key)) notify();
  };
  media.forEach(query => query.addEventListener("change", notify));
  window.addEventListener("storage", onStorage);
  window.addEventListener(changeEvent, notify);
  return () => {
    media.forEach(query => query.removeEventListener("change", notify));
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changeEvent, notify);
  };
}

export function useInterfacePreferences() {
  return useSyncExternalStore(subscribe, snapshot);
}

export const setAccent = (id: AccentId) => save(keys.accent, id);
export const setReducedMotion = (enabled: boolean) => save(keys.motion, String(enabled));
export const setHoverPreview = (enabled: boolean) => save(keys.hover, String(enabled));
export const setTheme = (id: ThemeId) => save(keys.theme, id);

export function applyInterfacePreferences(preferences = snapshot()) {
  const root = document.documentElement;
  root.dataset.theme = preferences.theme;
  root.dataset.scheme = preferences.dark ? "dark" : "light";
  root.dataset.accent = preferences.accent;
  root.dataset.reduceMotion = String(preferences.reduceMotion);
  root.dataset.hoverPreview = String(preferences.hoverPreview);
  root.style.setProperty("--color-signal", ACCENT_COLORS[preferences.accent]);
  root.classList.toggle("dark", preferences.dark);
}
