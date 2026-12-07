"use strict";
const preferenceKey = "astro.orbit-demo.preferences.v1";
const appearanceModes = ["light", "dark", "system"];
const accentOptions = [...document.querySelectorAll('input[name="accent"]')];
const systemAppearance = matchMedia("(prefers-color-scheme: dark)");
const systemMotion = matchMedia("(prefers-reduced-motion: reduce)");
function readPreferences() {
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(preferenceKey));
  } catch {}
  return {
    theme: appearanceModes.includes(stored?.theme) ? stored.theme : "light",
    accent:
      accentOptions.find((input) => input.value === stored?.accent)?.value ??
      "lime",
    motion: stored?.motion === true,
    hover: stored?.hover !== false,
  };
}
const preferences = readPreferences();
function applyAppearance() {
  const dark =
    preferences.theme === "dark" ||
    (preferences.theme === "system" && systemAppearance.matches);
  document.documentElement.dataset.accent = preferences.accent;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  return dark;
}
applyAppearance();
function showPreferences() {
  const dark = applyAppearance();
  document.documentElement.classList.toggle("quiet", preferences.motion);
  const quick = $("#quick-theme");
  quick.innerHTML = icon(dark ? "Sun" : "MoonStar");
  quick.setAttribute("aria-label", dark ? "切换至浅色" : "切换至深色");
  $("#motion").checked = preferences.motion || systemMotion.matches;
  $("#motion").disabled = systemMotion.matches;
  $("#motion").title = systemMotion.matches ? "系统已启用减少动态效果" : "";
  $("#hover").checked = preferences.hover;
  for (const input of accentOptions) {
    input.checked = input.value === preferences.accent;
    if (input.checked)
      $("#accent-name").textContent = input.getAttribute("aria-label");
  }
  for (const input of $$('input[name="theme"]'))
    input.checked = input.value === preferences.theme;
}
function updatePreference(key, value) {
  preferences[key] = value;
  if (key === "hover" && !value) clearHover();
  showPreferences();
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(preferences));
  } catch {
    toast("偏好将在本次预览中生效");
  }
}
function initPreferences() {
  for (const input of $$('input[name="theme"]')) {
    input.onchange = () => updatePreference("theme", input.value);
  }
  for (const input of accentOptions) {
    input.onchange = () => updatePreference("accent", input.value);
  }
  $("#motion").onchange = (e) => updatePreference("motion", e.target.checked);
  $("#hover").onchange = (e) => updatePreference("hover", e.target.checked);
  $("#quick-theme").onclick = () =>
    updatePreference("theme", applyAppearance() ? "light" : "dark");
  $("#return-studio").onclick = () => switchView("studio");
  systemAppearance.addEventListener("change", showPreferences);
  systemMotion.addEventListener("change", showPreferences);
  showPreferences();
}
