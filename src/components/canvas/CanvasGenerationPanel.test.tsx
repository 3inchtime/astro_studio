import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import CanvasGenerationPanel from "./CanvasGenerationPanel";
import { IMAGE_MODEL_CATALOG } from "../../lib/modelCatalog";
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
it("shows free resized frames as a localized custom preset", () => {
  render(
    <CanvasGenerationPanel
      prompt=""
      imageModel="gpt-image-2"
      frame={{ x: 0, y: 0, width: 300, height: 200, aspect: "free" }}
      disabled={false}
      isGenerating={false}
      onPromptChange={vi.fn()}
      onGenerate={vi.fn()}
      onFrameAspectChange={vi.fn()}
    />,
  );
  const generate = screen.getByRole("button", { name: "canvas.generate" });
  expect(generate).toHaveTextContent("canvas.generate");
  expect(generate).toBeDisabled();
  expect(generate).toHaveAccessibleDescription("canvas.promptRequired");
  expect(
    screen.getByRole("combobox", { name: "canvas.framePreset" }),
  ).toHaveValue("custom");
  expect(
    screen.getByRole("option", { name: "canvas.customAspect" }),
  ).toHaveValue("custom");
});

it("offers each image generation ratio once and reflects restored non-preset frames", () => {
  render(<CanvasGenerationPanel
    prompt="" imageModel="gemini-nano-banana-3"
    frame={{ x: -12, y: 8, width: 500, height: 200, aspect: "5:2" }}
    disabled={false} isGenerating={false}
    onPromptChange={vi.fn()} onGenerate={vi.fn()} onFrameAspectChange={vi.fn()}
  />);
  const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "canvas.framePreset" });
  const ratios = new Set(IMAGE_MODEL_CATALOG.flatMap(model => model.parameterCapabilities.aspectRatios ?? []));
  const choices = Array.from(select.options, option => option.value);
  expect(choices).toEqual(expect.arrayContaining([...ratios, "custom"]));
  expect(new Set(choices).size).toBe(choices.length);
  expect(select).toHaveValue("custom");
});
