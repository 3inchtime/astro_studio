import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GenerationGrid from "./GenerationGrid";
import type { GenerationResult } from "../../types";

vi.mock("../../lib/api", () => ({
  toAssetUrl: (path: string) => path,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { id: number }) => values?.id ? key + " " + values.id : key,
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
        variant_number: 2,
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

  it("separates record-only restoration and identifies a cleanup within seven days", () => {
    const row = buildResult("empty", 0, 0);
    row.generation.deleted_at = new Date(Date.now() - 28 * 86400000).toISOString();
    const restore = vi.fn();
    render(<GenerationGrid results={[{ ...row, images: [] }]} onSelect={vi.fn()} onRestore={restore}
      viewMode="list" showTrashedRecords retentionDays={30} />);
    expect(screen.getByText("library.recordOnly")).toBeVisible();
    expect(screen.getByText("library.daysLeft")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /library.restoreRecord/ }));
    expect(restore).toHaveBeenCalledWith("generation-empty");
  });

  it("flips the image to real parameters and back while keeping the control focused", () => {
    render(<GenerationGrid results={[buildResult("wide", 1536, 1024)]} onSelect={vi.fn()} />);
    const flip = screen.getByRole("button", { name: "collectionDesign.flip" });
    flip.focus();
    fireEvent.click(flip);
    expect(screen.getByText("gallery.format")).toBeVisible();
    expect(screen.getByText("PNG")).toBeVisible();
    const front = screen.getByRole("button", { name: "collectionDesign.front" });
    expect(front).toHaveFocus();
    fireEvent.click(front);
    expect(screen.queryByText("gallery.format")).not.toBeInTheDocument();
    expect(flip).toHaveFocus();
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

  it("dismisses a pending hover preview when the preference is disabled", () => {
    vi.useFakeTimers();
    try {
      render(<GenerationGrid results={[buildResult("wide", 1536, 1024)]} onSelect={vi.fn()} />);
      const caption = screen.getByText("Prompt wide").closest("label")!;
      fireEvent.pointerEnter(caption, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(410));
      expect(document.querySelector(".proof-hover-preview img")).toHaveAttribute("src", "/tmp/wide.png");
      act(() => {
        localStorage.setItem("astro-hover-preview", "false");
        window.dispatchEvent(new Event("astro-interface-change"));
      });
      expect(document.querySelector(".proof-hover-preview")).toBeNull();
      fireEvent.pointerLeave(caption);
      fireEvent.pointerEnter(caption, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(410));
      expect(document.querySelector(".proof-hover-preview")).toBeNull();
    } finally {
      localStorage.removeItem("astro-hover-preview");
      vi.useRealTimers();
    }
  });

  it("scrolls the filmstrip on a drag while preserving short clicks for preview", () => {
    const preview = vi.fn();
    const { container } = render(<GenerationGrid results={[buildResult("wide", 1536, 1024)]} viewMode="filmstrip" onSelect={vi.fn()} onPreview={preview} />);
    const image = screen.getByAltText("Prompt wide");
    const pointer = { pointerType: "mouse", pointerId: 2, button: 0, clientY: 20 };
    fireEvent.pointerDown(image, { ...pointer, clientX: 95 });
    fireEvent.pointerMove(image, { ...pointer, clientX: 45 });
    fireEvent.pointerUp(image, { ...pointer, clientX: 45 });
    fireEvent.click(image, { detail: 1 });
    expect(preview).not.toHaveBeenCalled();
    expect(container.firstElementChild!.scrollLeft).toBe(50);
    fireEvent.pointerDown(image, { ...pointer, clientX: 95 });
    fireEvent.pointerUp(image, { ...pointer, clientX: 92 });
    fireEvent.click(image, { detail: 1 });
    expect(preview).toHaveBeenCalledOnce();
  });

  it("limits marquee selection to visible cards when dragged outside a horizontal strip", () => {
    const select = vi.fn();
    const { container } = render(<GenerationGrid results={[buildResult("hidden", 100, 100), buildResult("visible", 100, 100)]}
      viewMode="filmstrip" selectionMode onMarquee={select} onToggleSelection={vi.fn()} onSelect={vi.fn()} />);
    const grid = container.querySelector<HTMLElement>(".proof-filmstrip")!;
    const rows = grid.querySelectorAll("article");
    vi.spyOn(grid, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 200, 100));
    vi.spyOn(rows[0], "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 90, 100));
    vi.spyOn(rows[1], "getBoundingClientRect").mockReturnValue(new DOMRect(110, 0, 100, 100));
    const start = screen.getByAltText("Prompt visible");
    const pointer = { pointerType: "mouse", pointerId: 4, button: 0 };
    fireEvent.pointerDown(start, { ...pointer, clientX: 160, clientY: 20 });
    fireEvent.pointerMove(start, { ...pointer, clientX: 10, clientY: 80 });
    expect(select).toHaveBeenLastCalledWith(new Set(["generation-visible"]));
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
    expect(detail.closest(".proof-card-stage")).toBeNull();
    expect(detail).toBeVisible();
    expect(checkbox.parentElement).toHaveClass("[@media(hover:none)]:opacity-100");
  });

  it("keeps folder management visible for pointer users without hover", () => {
    render(<GenerationGrid results={[buildResult("wide", 1536, 1024)]} favoriteMode="manage" onManageFolders={vi.fn()} onSelect={vi.fn()} />);
    const favoriteWrapper = screen.getByTestId("favorite-image-wide").parentElement;
    expect(favoriteWrapper).toHaveClass("h-8", "w-8");
    expect(favoriteWrapper?.closest(".proof-card-stage")).toBeNull();
    expect(favoriteWrapper).toBeVisible();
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
    expect(screen.getByText("library.variant 2")).toBeInTheDocument();
    expect(screen.getByText("1536 × 1024 px")).toBeInTheDocument();
  });
});
