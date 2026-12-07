import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_ID, THEME_CATALOG, resolveThemeId } from "./themes";

describe("appearance preference", () => {
  it("offers light, dark and system, with day as the default", () => {
    expect(THEME_CATALOG.map(theme => theme.id)).toEqual(["pure-light", "pure-black", "system"]);
    expect(resolveThemeId("system")).toBe("system");
    expect(resolveThemeId(null)).toBe(DEFAULT_THEME_ID);
    expect(resolveThemeId("unknown")).toBe("pure-light");
  });

  it.each(["pure-black", "dark", "ocean-depths", "forest-canopy", "tech-innovation", "midnight-galaxy"])(
    "restores %s as night mode", value => expect(resolveThemeId(value)).toBe("pure-black"),
  );

  it.each(["pure-light", "light", "sunset-boulevard", "modern-minimalist", "golden-hour", "arctic-frost", "desert-rose", "botanical-garden"])(
    "restores %s as day mode", value => expect(resolveThemeId(value)).toBe("pure-light"),
  );
});
