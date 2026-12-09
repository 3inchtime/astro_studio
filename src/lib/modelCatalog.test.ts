import { describe, expect, it } from "vitest";
import { IMAGE_MODEL_CATALOG, findImageModel, getImageModelCatalogEntry } from "./modelCatalog";

describe("model catalog", () => {
  it("exposes common GPT Image 2 output sizes from the OpenAI API", () => {
    expect(
      getImageModelCatalogEntry("gpt-image-2").parameterCapabilities.sizes,
    ).toEqual([
      "auto",
      "1024x1024",
      "1536x1024",
      "1024x1536",
      "2048x2048",
      "2048x1152",
      "3840x2160",
      "2160x3840",
    ]);
  });

  it("keeps GPT Image 2 moderation and input fidelity hidden in the composer", () => {
    expect(
      getImageModelCatalogEntry("gpt-image-2").parameterCapabilities
        .moderationLevels,
    ).toEqual(["auto"]);
    expect(
      getImageModelCatalogEntry("gpt-image-2").parameterCapabilities
        .inputFidelityOptions,
    ).toEqual(["high"]);
  });

  it("keeps Gemini image models on the supported aspect-ratio presets", () => {
    expect(
      getImageModelCatalogEntry("nano-banana").parameterCapabilities.sizes,
    ).toEqual(["1024x1024", "1536x1024", "1024x1536"]);
  });
});

it("separates new model capabilities instead of exposing OpenAI controls everywhere", () => {
  expect(
    getImageModelCatalogEntry("gpt-image-2.5-flare").parameterCapabilities
      .qualities,
  ).toContain("max");
  expect(
    getImageModelCatalogEntry("gpt-image-2").parameterCapabilities.qualities,
  ).not.toContain("max");
  expect(
    getImageModelCatalogEntry("gemini-nano-banana-2.1").connectionDefaults
      .generationUrl,
  ).toMatch(/\/interactions$/);
});

it.each(["gpt-image-2.6-flare", "gpt-image-2.6-sunburst"])(
  "exposes the complete 2.6 catalog for %s without rewriting 2.5 profiles",
  (model) => {
    const entry = getImageModelCatalogEntry(model);
    expect(entry.providerModelId).toBe(model);
    expect(entry.parameterCapabilities.outputFormats).toEqual([
      "png",
      "jpeg",
      "webp",
      "svg",
      "gif",
    ]);
    expect(entry.parameterCapabilities.qualities).toContain("max");
    expect(entry.parameterCapabilities.imageCounts).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(entry.parameterCapabilities.moderationLevels).toEqual([
      "auto",
      "low",
    ]);
    expect(
      getImageModelCatalogEntry("gpt-image-2.5-flare").providerModelId,
    ).toBe("gpt-image-2.5-flare");
  },
);

it("resolves a manifest-only extension, its aliases and existing protocol presets", async () => {
  const { createImageCatalog } = await import("./modelCatalog");
  const { default: fixture } = await import("../../shared/fixtures/image-model-extension.json");
  const catalog = createImageCatalog(fixture);
  const entry = catalog.find("former-fixture-id");
  expect(entry).toBe(catalog.find("provider-fixture-model"));
  expect(entry).toBe(catalog.find("fixture-interactions"));
  expect(entry?.protocol).toBe("gemini-interactions");
  expect(entry?.parameterCapabilities.outputFormats).toEqual(["png", "jpeg"]);
  expect(entry?.connectionDefaults.generationUrl).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
});

it("resolves the same builtin aliases as the persisted provider profiles", () => {
  expect(getImageModelCatalogEntry("gemini-3-pro-image-preview").id).toBe("nano-banana-pro");
  expect(getImageModelCatalogEntry("gemini-2.5-flash-image").id).toBe("nano-banana");
});

it("offers only OpenAI and Google image models", () => {
  expect(new Set(IMAGE_MODEL_CATALOG.map(model => model.provider))).toEqual(new Set(["openai", "google"]));
});

it("registers Nano Banana 3 on the existing basic Gemini workflow", () => {
  const model = findImageModel("gemini-nano-banana-3");
  const previous = getImageModelCatalogEntry("gemini-nano-banana-2.1");
  expect(model).toMatchObject({
    id: "gemini-nano-banana-3",
    label: "Nano Banana 3",
    providerModelId: "gemini-nano-banana-3",
    provider: "google",
    protocol: "gemini-interactions",
    supportsEdit: true,
    advancedOptions: false,
    connectionDefaults: previous.connectionDefaults,
    parameterCapabilities: previous.parameterCapabilities,
  });
});
