import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { installFixture } from "./ui-fixture.mjs";

const dist = resolve(process.argv[2] ?? "dist");
const browser = await chromium.launch({ channel: "chrome" });
const failures = [];

async function check(width, height, locale, theme, fontSize) {
  const page = await browser.newPage({ viewport: { width, height }, locale, reducedMotion: "reduce" });
  page.setDefaultTimeout(6000);
  const fail = message => failures.push(`${width} ${locale} ${new URL(page.url()).pathname}: ${message}`);
  page.on("pageerror", error => fail(error.message));
  await page.addInitScript(installFixture, { locale, theme, fontSize, longSettings: true });
  await page.route("**/*", route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== "http://localhost") return route.abort();
    if (pathname.startsWith("/fixture/")) {
      const sample = pathname === "/fixture/a" ? "silver" : "carbon";
      return route.fulfill({ path: resolve("docs/demos/orbit-studio/assets", sample + ".webp") });
    }
    const asset = /^\/assets\/[\w.-]+$/.test(pathname);
    return route.fulfill({ path: resolve(dist, asset ? pathname.slice(1) : "index.html") });
  });
  const first = selector => page.locator(selector).first();
  async function visit(path, selector) {
    await page.goto("http://localhost" + path);
    await first(selector).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const bad = await page.evaluate(() => {
      const errors = [];
      if (window.__THREE__) errors.push("3D renderer loaded before opening a model");
      const nav = [...document.querySelectorAll(".studio-nav-item")];
      const compact = innerWidth <= 1100 || innerHeight <= 680;
      const size = compact ? 40 : 44;
      if (nav.length !== 10 || nav.some(el => {
        const rect = el.getBoundingClientRect();
        return rect.width !== size || rect.height !== size || rect.bottom > innerHeight ||
          !el.getAttribute("aria-label") || !el.contains(document.elementFromPoint(rect.x + size/2, rect.y + size/2));
      })) errors.push("navigation size, name or reachability");
      if (document.documentElement.scrollWidth > innerWidth) errors.push("document overflow");
      return errors;
    });
    bad.forEach(fail);
  }
  async function verify(selector, predicate, reason) {
    const elements = page.locator(selector);
    if (!(await elements.count()) || !(await elements.evaluateAll(predicate))) fail(reason);
  }

  await visit("/projects/p", ".project-home h1");
  const navLink = first(".studio-destinations a");
  await navLink.focus();
  await verify(".studio-control-tooltip, .studio-keyboard-hint", tips =>
    tips.length === 1 && tips[0].innerText === document.activeElement.ariaLabel, "missing or duplicate navigation hint");
  await page.keyboard.press("Escape");
  if (await page.locator("[role=tooltip]").count()) fail("Escape left navigation hint visible");
  await verify(".project-home h1", ([title]) =>
    title.clientHeight <= parseFloat(getComputedStyle(title).lineHeight) * 2 + 1, "project heading exceeds two lines");
  await verify(".proof-tools", ([form]) => {
    const control = form.querySelector(".proof-filter-actions button");
    return Math.abs(form.querySelector("input").getBoundingClientRect().y - control.getBoundingClientRect().y) <= 1;
  }, "orphaned project filter buttons");
  await first(".proof-date [aria-haspopup=dialog]").click();
  await first(".proof-date-dialog").waitFor();
  await verify(".proof-date-dialog", ([dialog]) => {
    const r = dialog.getBoundingClientRect();
    const buttons = [...dialog.querySelectorAll("button")].filter(btn => !btn.disabled);
    return r.x >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && buttons.every(btn => {
      const b = btn.getBoundingClientRect();
      if (btn.matches(".rdp-day_button")) {
        const day = btn.closest("td").getBoundingClientRect();
        if (b.left < day.left - 1 || b.right > day.right + 1 || b.width < 24 || b.height < 24) return false;
      }
      return btn.contains(document.elementFromPoint(b.x + b.width/2, b.y + b.height/2));
    });
  }, "date controls clipped or blocked");
  await page.keyboard.press("Escape");
  await first(".proof-date-dialog").waitFor({ state: "detached" });
  if (width >= 960) {
    await verify(".conversation-search-field", ([field]) => {
      const icon = field.querySelector("svg").getBoundingClientRect();
      const input = field.querySelector("input").getBoundingClientRect();
      return field.offsetHeight === 36 && icon.width === icon.height && icon.right <= input.left;
    }, "conversation search on direct project load");
  }

  await visit("/projects/p/chat/c", ".proof-image-sheet [data-preview-image-id]");
  await verify(".proof-composer-options", ([row]) =>
    row.scrollWidth <= row.clientWidth + 1, "default generation actions require horizontal scrolling");
  await verify(".proof-composer-options .model-picker-trigger span", ([name]) =>
    name.closest(".proof-composer-options").clientWidth < 580 || name.scrollWidth <= name.clientWidth + 1,
    "model name clipped despite available toolbar space");
  await verify(".proof-image-sheet .proof-image-actions", rows => rows.length === 2 && rows.every(row => {
    const bounds = row.getBoundingClientRect();
    const buttons = [...row.querySelectorAll("button")].filter(btn => btn.offsetWidth);
    return getComputedStyle(row).opacity === "1" && buttons.length >= 4 &&
      buttons.every(btn => btn.getBoundingClientRect().bottom <= bounds.bottom + 1) &&
      bounds.bottom <= row.closest(".proof-image-sheet").getBoundingClientRect().bottom + 1;
  }), "multi-image actions hidden or clipped");
  await verify(".generation-tools a svg", ([icon]) => {
    const rect = icon.getBoundingClientRect();
    return rect.width === rect.height && rect.width >= 16;
  }, "compressed project navigation icon");
  await verify(".generation-tools [aria-controls=workspace-sidebar]", buttons =>
    buttons.some(btn => btn.offsetWidth > 0) === (innerWidth < 960), "redundant sidebar toggle");
  await verify(".composer-parameter-choices .configured-model-picker > label", ([label]) =>
    label.clientWidth <= 1 || label.scrollWidth <= label.clientWidth + 1, "clipped model label");
  const more = page.locator(".proof-image-sheet .proof-image-more summary");
  const openMenus = page.locator(".proof-image-more[open]");
  await more.first().click();
  await more.last().click();
  if (await openMenus.count() !== 1 || !await more.last().evaluate(el => el.parentElement.open)) fail("multiple image menus open");
  const prompt = first(".proof-composer textarea");
  await prompt.click();
  if (await openMenus.count() || !await prompt.evaluate(el => el === document.activeElement)) fail("outside click on prompt did not dismiss image menu");
  await more.first().press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  if (await openMenus.count() || !await more.first().evaluate(el => el === document.activeElement)) fail("image menu did not return focus on Escape");
  await more.first().press("Enter");
  await page.keyboard.press("Shift+Tab");
  if (await openMenus.count()) fail("image menu stayed open after tabbing away");
  const outputs = page.locator(".composer-output-choices .custom-select-trigger");
  await outputs.last().press("Enter");
  await first("[data-select-popup] input").waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+Tab");
  if (await page.locator("[data-select-popup]").count() ||
    !await outputs.first().evaluate(el => el === document.activeElement)) fail("reverse Tab left the composer parameter row");
  const advanced = first(".proof-advanced-toggle");
  await advanced.press("Enter");
  await first("body > .composer-advanced-panel").waitFor();
  await verify("body > .composer-advanced-panel", ([panel]) => {
    const rect = panel.getBoundingClientRect();
    const icon = panel.querySelector(".composer-advanced-heading svg").getBoundingClientRect();
    return rect.y >= 0 && rect.bottom <= innerHeight && icon.width === icon.height && icon.width >= 16;
  }, "advanced panel geometry");
  await verify("body > .composer-advanced-panel", ([panel]) =>
    panel.querySelector("button") === document.activeElement, "advanced panel did not receive keyboard focus");
  await page.keyboard.press("Tab");
  const advancedChoice = first("body > .composer-advanced-panel .custom-select-trigger:enabled");
  if (!await advancedChoice.evaluate(el => el === document.activeElement)) fail("Tab went behind the advanced panel");
  await advancedChoice.press("Enter");
  await first("[data-select-popup]").waitFor();
  await page.keyboard.press("Tab");
  const nextChoice = page.locator("body > .composer-advanced-panel .custom-select-trigger:enabled").nth(1);
  if (await page.locator("[data-select-popup]").count() ||
    !await nextChoice.evaluate(el => el === document.activeElement)) fail("Tab did not advance to next parameter");
  await nextChoice.press("Enter");
  await first("[data-select-popup]").waitFor();
  await page.keyboard.press("Escape");
  await first("[data-select-popup]").waitFor({ state: "detached" });
  if (!await page.evaluate(() => document.activeElement.matches("body > .composer-advanced-panel .custom-select-trigger"))) {
    fail("Escape dismissed advanced settings together with the listbox");
  }
  await page.keyboard.press("Escape");
  await first("body > .composer-advanced-panel").waitFor({ state: "detached" });
  if (!await advanced.evaluate(btn => btn === document.activeElement)) fail("advanced trigger did not regain focus");
  if (width >= 960) {
    await first(".generation-tools a").click();
    await first(".project-home h1").waitFor();
    await verify(".conversation-search-field", ([input]) =>
      input.offsetHeight === 36, "sidebar size changed after visiting generation");
  }

  await visit("/generate", ".generation-mode");
  await page.locator(".generation-mode").last().click();
  await first(".react-flow textarea").fill("Studio lights");
  await first(".workflow-secondary").click();
  const choices = page.locator(".comparison-options input:enabled");
  await choices.nth(1).waitFor();
  const checkComparison = () => verify(".comparison-header, .comparison-dialog footer output, .comparison-primary",
    controls => controls.length === 3 && controls.every(control => {
      const r = control.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && control.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), "comparison header, estimate or start button out of reach");
  await checkComparison();
  await choices.nth(1).press("Space");
  if (await first(".comparison-primary").isDisabled()) fail("comparison did not enable after choosing a second model");
  await choices.last().focus();
  await checkComparison();
  await page.keyboard.press("Escape");
  await visit("/favorites", ".favorite-folder-links");
  await verify(".proof-scroll, .favorite-folder-links", elements =>
    elements.every(el => el.scrollWidth <= el.clientWidth + 1), "folder text leaks into adjacent cards");
  await visit("/extract", ".extract-history-entry");
  await verify(".extract-history-entry", entries => entries.every(row => {
    const text = row.querySelector("p");
    return text.clientWidth >= 100 && text.scrollWidth <= text.clientWidth + 1;
  }), "history date or excerpt squeezed");
  await visit("/settings?tab=model", "#provider-api-key");
  await verify(".settings-model-choice", buttons => {
    const rects = buttons.map(b => b.getBoundingClientRect());
    return rects.every(b => Math.abs(b.height - rects[0].height) <= 1) &&
      rects.filter(b => b.y === rects[0].y).length === 3;
  }, "model choices are not aligned");
  await verify("#provider-name, #provider-api-key", fields => {
    const [a,b] = fields.map(field => field.getBoundingClientRect());
    return a.height === b.height && a.y === b.y && a.bottom <= innerHeight - 4;
  }, "credential fields misaligned or not fully visible");
  await first("#llm-api-key").waitFor();
  const verifySettingsWidth = () => verify(".settings-scroll", ([sheet]) =>
    sheet.scrollWidth <= sheet.clientWidth + 1, "long image or language provider name overflowed settings");
  await verifySettingsWidth();
  if (locale === "de") {
    await page.setViewportSize({ width: 1001, height: 680 });
    await verifySettingsWidth();
    await page.setViewportSize({ width, height });
  }
  await visit("/settings?tab=logs", ".settings-log-stream .whitespace-pre-wrap");
  await verify(".settings-log-stream", ([stream]) =>
    stream.scrollWidth <= stream.clientWidth + 1, "runtime log target or message overflowed");
  await visit("/modeling", ".modeling-start button");
  await visit("/canvas", ".canvas-document-bar h1");
  const inspector = first('[aria-controls="canvas-inspector"]');
  const open = await inspector.getAttribute("aria-expanded") === "true";
  if (!open) await inspector.click();
  await first("#canvas-tab-generation").click();
  await verify(".canvas-inspector-tab span", labels =>
    labels.every(label => label.scrollWidth <= label.clientWidth + 1), "truncated inspector tabs");
  await verify("#canvas-panel-generation .canvas-frame-preset", ([preset]) => {
    const natural = preset.cloneNode(true);
    natural.style.cssText = "position:absolute;visibility:hidden;width:max-content;max-width:none";
    preset.after(natural);
    const fits = natural.offsetWidth <= preset.offsetWidth + 1;
    natural.remove();
    return fits;
  }, "frame preset text clipped");
  await verify("#canvas-panel-generation button[aria-busy]", ([button]) => {
    const rect = button.getBoundingClientRect();
    return rect.bottom <= innerHeight && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.bottom - 4));
  }, "canvas generation button clipped below the viewport");
  const settings = first(".canvas-generation-options summary");
  await settings.click();
  await first(".canvas-generation-options select").waitFor();
  await verify(".canvas-generation-options", ([panel]) =>
    panel.scrollWidth <= panel.clientWidth + 1, "advanced canvas controls too wide");
  await settings.click();
  if (!open) await page.keyboard.press("Escape");
  await verify(".canvas-document-bar select", ([select]) => {
    const values = Array.from(select.options, opt => opt.value);
    return ["1:8","8:1","21:9","4:5","custom"].every(ratio => values.includes(ratio));
  }, "frame presets missing");
  await verify(".canvas-tool-rail, .canvas-viewbar, .canvas-tool-options", bars => bars.every(bar => {
    const box = bar.getBoundingClientRect();
    return bar.scrollHeight <= bar.clientHeight + 1 && bar.scrollWidth <= bar.clientWidth + 1 &&
      [...bar.querySelectorAll("button")].every(btn => {
        const rect = btn.getBoundingClientRect();
        return rect.y >= box.y && rect.bottom <= box.bottom + 1 &&
          btn.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      });
  }), "drawing controls clipped or obscured");
  for (const aspect of ["1:8","8:1","21:9"]) {
    await first(".canvas-document-bar select").selectOption(aspect);
    const ratio = await first(".canvas-proof-frame").evaluate(el => {
      const frame = el.getBoundingClientRect(), stage = el.parentElement.getBoundingClientRect();
      if (frame.x < stage.x || frame.y < stage.y || frame.right > stage.right || frame.bottom > stage.bottom) return 0;
      return frame.width / frame.height;
    });
    const [w,h] = aspect.split(":").map(Number);
    if (Math.abs(ratio - w / h) > 0.01) fail("misframed " + aspect);
  }
  if (width === 1440) {
    await first(".canvas-document-bar select").selectOption("4:5");
    await page.setViewportSize({ width: 900, height: 600 });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await verify(".canvas-proof-frame", ([el]) => {
      const a = el.getBoundingClientRect(), p = el.parentElement.getBoundingClientRect();
      return a.left >= p.left && a.right <= p.right && a.top >= p.top && a.bottom <= p.bottom &&
        Math.abs(a.x * 2 + a.width - p.x * 2 - p.width) < 2 && Math.abs(a.y * 2 + a.height - p.y * 2 - p.height) < 2;
    }, "canvas lost its fitted framing after resizing the window");
  }
  await page.close();
}

try {
  await check(900, 600, "zh-CN", "pure-light", "medium");
  await check(900, 600, "de", "pure-light", "large");
  await check(960, 640, "en", "pure-black", "large");
  await check(1440, 900, "zh-CN", "pure-light", "medium");
  assert.deepEqual(failures, []);
  console.log("Desktop layout checks passed");
} finally {
  await browser.close();
}
