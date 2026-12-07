import { useLayoutEffect } from "react";
import { applyInterfacePreferences, setTheme, useInterfacePreferences } from "./useInterfacePreferences";

export function useTheme() {
  const preferences = useInterfacePreferences();
  useLayoutEffect(() => {
    applyInterfacePreferences(preferences);
    // Normalize legacy IDs when the desktop restores an existing installation.
    try {
      if (localStorage.getItem("astro-theme") !== preferences.theme) localStorage.setItem("astro-theme", preferences.theme);
    } catch { /* Session preferences still work without storage. */ }
  }, [preferences]);
  return { theme: preferences.theme, dark: preferences.dark, setTheme };
}
