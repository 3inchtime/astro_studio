import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GenerationGrid from "./GenerationGrid";
import type { GenerationResult } from "../../types";

vi.mock("../../lib/api", () => ({
  toAssetUrl: (path: string) => path,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../favorites/FavoriteButton", () => ({
  default: ({ imageId }: { imageId: string }) => (
    <div data-testid={`favorite-${imageId}`} />
  ),
}));

function buildResult(
  id: string,
  width: number,
  height: number,
): GenerationResult {
  return {
    generation: {
      id: `generation-${id}`,
      prompt: `Prompt ${id}`,
      engine: "gpt-image-2",
      request_kind: "generate",
      size: `${width}x${height}`,
      quality: "auto",
      background: "auto",
      output_format: "png",
      output_compression: 100,
      moderation: "auto",
      input_fidelity: "high",
      image_count: 1,
      source_image_count: 0,
      source_image_paths: [],
      status: "completed",
      created_at: "2026-05-07T00:00:00Z",
      deleted_at: null,
    },
    images: [
      {
        id: `image-${id}`,
        generation_id: `generation-${id}`,
        file_path: `/tmp/${id}.png`,
        thumbnail_path: `/tmp/${id}-thumb.png`,
        width,
        height,
        file_size: 1024,
      },
    ],
  };
}

describe("GenerationGrid", () => {
  it("opens deleted records without an image while leaving them out of image batch selection", () => {
    const result = { ...buildResult("failed", 0, 0), images: [] };
    const inspect = vi.fn();
    const { rerender } = render(
      <GenerationGrid results={[result]} onSelect={inspect} viewMode="list" showTrashedRecords selectionMode onToggleSelection={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Prompt failed/ }));
    expect(inspect).toHaveBeenCalledWith(result);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    rerender(<GenerationGrid results={[result]} onSelect={inspect} viewMode="list" />);
    expect(screen.queryByText(result.generation.prompt)).not.toBeInTheDocument();
  });

  it("fills the available width with explicit masonry columns", () => {
    const { container } = render(<GenerationGrid results={Array.from({ length: 6 }, (_, i) => buildResult(String(i), 1024, 1024))} onSelect={vi.fn()} />);
    const grid = container.firstElementChild;
    expect(grid).toHaveClass("grid");
    expect(grid).not.toHaveClass("columns-[220px]");
    expect(grid?.querySelectorAll("[data-gallery-column]").length).toBeGreaterThan(0);
  });

  it("sizes gallery previews from each image aspect ratio instead of forcing squares", () => {
    render(
      <GenerationGrid
        results={[
          buildResult("wide", 1536, 1024),
          buildResult("portrait", 1024, 1536),
        ]}
        onSelect={vi.fn()}
      />,
    );

    const wideFrame = screen.getByAltText("Prompt wide").parentElement;
    const portraitFrame = screen.getByAltText("Prompt portrait").parentElement;

    expect(wideFrame).toHaveStyle({ aspectRatio: "1536 / 1024" });
    expect(portraitFrame).toHaveStyle({ aspectRatio: "1024 / 1536" });
    expect(screen.getByAltText("Prompt wide")).not.toHaveClass("aspect-square");
    expect(screen.getByAltText("Prompt portrait")).not.toHaveClass(
      "aspect-square",
    );
  });

  it("keeps masonry previews out of hover transforms so images stay painted in columns", () => {
    const { container } = render(
      <GenerationGrid
        results={[buildResult("wide", 1536, 1024)]}
        onSelect={vi.fn()}
      />,
    );

    const card = container.firstElementChild?.firstElementChild;
    const image = screen.getByAltText("Prompt wide");

    expect(card?.className).not.toContain("hover:-translate-y");
    expect(image.className).not.toContain("group-hover:scale");
    expect(image.className).not.toContain("transition-transform");
  });

  it("opens the preview from the image area and opens details from a dedicated button", () => {
    const onPreview = vi.fn();
    const onSelect = vi.fn();

    render(
      <GenerationGrid
        results={[buildResult("wide", 1536, 1024)]}
        onPreview={onPreview}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "lightbox.preview Prompt wide" }));

    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ id: "generation-wide" }),
    }), 0, expect.objectContaining({ imageId: "image-wide" }));
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "gallery.detail" }));

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({
      generation: expect.objectContaining({ id: "generation-wide" }),
    }));
  });

  it("keeps record selection separate from preview and detail actions", () => {
    const onToggleSelection = vi.fn();
    const onSelect = vi.fn();
    const onPreview = vi.fn();
    render(<GenerationGrid results={[buildResult("wide", 1536, 1024)]} selectedIds={new Set(["generation-wide"])} onToggleSelection={onToggleSelection} onSelect={onSelect} onPreview={onPreview} />);
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    expect(onToggleSelection).toHaveBeenCalledWith("generation-wide");
    expect(onSelect).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
  });

  it.each(["list", "masonry"] as const)("toggles a record from its image while selecting in %s view", (viewMode) => {
    const toggle = vi.fn();
    const preview = vi.fn();
    render(<GenerationGrid
      results={[buildResult("wide", 1536, 1024)]} viewMode={viewMode} selectionMode
      selectedIds={new Set()} onToggleSelection={toggle} onSelect={vi.fn()} onPreview={preview}
    />);
    const imageButton = screen.getByRole("button", { name: "studio.collection.selectRecord" });
    expect(imageButton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(imageButton);
    expect(toggle).toHaveBeenCalledWith("generation-wide");
    expect(preview).not.toHaveBeenCalled();
  });

  it("keeps image controls quiet until interaction while preserving a full keyboard checkbox target", () => {
    render(<GenerationGrid results={[buildResult("wide", 1536, 1024)]} selectedIds={new Set()} onToggleSelection={vi.fn()} onSelect={vi.fn()} />);
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).toHaveClass("h-8", "w-8");
    expect(checkbox.parentElement).toHaveClass("opacity-0", "focus-within:opacity-100");
    expect(checkbox.parentElement?.className).not.toContain("bg-black");
    const detail = screen.getByRole("button", { name: "gallery.detail" });
    expect(detail).toHaveClass("h-8", "w-8");
    expect(detail.parentElement).toHaveClass("group-focus-within:opacity-100", "[@media(hover:none)]:opacity-100");
    expect(checkbox.parentElement).toHaveClass("[@media(hover:none)]:opacity-100");
  });

  it("keeps folder management visible for pointer users without hover", () => {
    render(<GenerationGrid results={[buildResult("wide", 1536, 1024)]} favoriteMode="manage" onManageFolders={vi.fn()} onSelect={vi.fn()} />);
    const favoriteWrapper = screen.getByTestId("favorite-image-wide").parentElement;
    expect(favoriteWrapper).toHaveClass("h-8", "w-8", "[@media(hover:none)]:opacity-100");
    expect(favoriteWrapper?.tagName).toBe("DIV");
  });

  it("renders results as a compact list when list view is selected", () => {
    const { container } = render(
      <GenerationGrid
        results={[buildResult("wide", 1536, 1024)]}
        viewMode="list"
        onSelect={vi.fn()}
      />,
    );

    const list = container.firstElementChild;
    const row = list?.firstElementChild;

    expect(list).toHaveClass("space-y-2");
    expect(list).not.toHaveClass("columns-2");
    expect(row).toHaveClass("grid", "grid-cols-[104px_minmax(0,1fr)_auto]");
    expect(screen.getByText("Prompt wide")).toBeInTheDocument();
    expect(screen.getByText("gpt-image-2")).toBeInTheDocument();
    expect(screen.getByText("1536x1024")).toBeInTheDocument();
  });
});
