import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./themeContrast";

const css = readFileSync("src/styles/globals.css", "utf8");

function colorsIn(selector: string) {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`Missing palette: ${selector}`);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    Array.from(block.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/gi), match => [match[1], match[2]]),
  );
}

describe("workspace theme readability", () => {
  for (const [mode, selector] of [["day", "@theme static {"], ["night", ':root[data-scheme="dark"] {']]) {
    it(`keeps ${mode} surfaces neutral and functional colors legible`, () => {
      const colors = colorsIn(selector);
      for (const surface of ["background", "surface", "surface-elevated", "subtle", "rail", "canvas"]) {
        const background = colors[surface];
        const channels = background.slice(1).match(/../g)!.map(value => parseInt(value, 16));
        expect(Math.max(...channels) - Math.min(...channels), surface).toBeLessThanOrEqual(12);
        for (const ink of ["foreground", "muted", "primary", "success", "warning", "error"]) {
          expect(contrastRatio(colors[ink], background), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(colors["control-border"], background)).toBeGreaterThanOrEqual(3);
      }
      expect(contrastRatio(colors.primary, colors["primary-foreground"])).toBeGreaterThanOrEqual(4.5);
    });
  }
});
