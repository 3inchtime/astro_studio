import { useUIStore } from "../lib/store";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GalleryPage from "./GalleryPage";
import type { GenerationResult } from "../types";

const searchGenerations = vi.fn();
const deleteGeneration = vi.fn();
const setActiveConversationId = vi.fn();
const navigate = vi.fn();
const realDate = Date;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: {
      language: "en",
      resolvedLanguage: "en",
    },
    t: (key: string) => key,
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigate,
}));

vi.mock("../lib/api", () => ({
  deleteGeneration: (...args: unknown[]) => deleteGeneration(...args),
  searchGenerations: (...args: unknown[]) => searchGenerations(...args),
}));

vi.mock("../lib/editSources", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/editSources")>();
  return {
    ...actual,
    savePendingEditSources: vi.fn(),
  };
});

vi.mock("../components/layout/AppLayout", () => ({
  useLayoutContext: () => ({
    setActiveConversationId,
  }),
}));

vi.mock("../components/gallery/EmptyCollectionState", () => ({
  default: () => <div data-testid="empty-state" />,
}));

vi.mock("../components/gallery/GenerationGrid", () => ({
  default: ({
    results,
    viewMode,
    selectedIds,
    onPreview,
    onSelect,
  }: {
    results: GenerationResult[];
    viewMode?: "masonry" | "list";
    selectedIds?: Set<string>;
    onPreview?: (result: GenerationResult, imageIndex: number) => void;
    onSelect: (result: GenerationResult) => void;
  }) => (
    <div data-testid="grid" data-view-mode={viewMode} data-selected={[...(selectedIds ?? [])].join(",")}>
      {results.map((result) => (
        <div key={result.generation.id}>
          <button onClick={() => onPreview?.(result, 1)}>
            Open preview {result.generation.id}
          </button>
          <button onClick={() => onSelect(result)}>
            Open detail {result.generation.id}
          </button>
        </div>
      ))}
    </div>
  ),
}));

vi.mock("../components/gallery/GenerationDetailPanel", () => ({
  default: ({
    result,
    onPreview,
    onDelete,
  }: {
    result: GenerationResult;
    onPreview?: (imageIndex: number) => void;
    onDelete: (id: string) => void;
  }) => (
    <div data-testid="detail-panel">
      <button onClick={() => onDelete(result.generation.id)}>Delete record</button>
      <button onClick={() => onPreview?.(0)}>
        Preview detail {result.generation.id}
      </button>
    </div>
  ),
}));

vi.mock("../components/lightbox/Lightbox", () => ({
  default: ({
    images,
    initialIndex,
  }: {
    images: Array<{
      imageId: string;
      generationId: string;
      path: string;
      thumbnailPath?: string;
    }>;
    initialIndex: number;
  }) => (
    <div data-testid="lightbox">
      <span data-testid="lightbox-index">{initialIndex}</span>
      {images.map((image) => (
        <span key={image.imageId} data-testid="lightbox-image">
          {image.imageId}:{image.generationId}:{image.path}:{image.thumbnailPath}
        </span>
      ))}
    </div>
  ),
}));

vi.mock("../components/gallery/PaginationControls", () => ({
  default: () => null,
}));

vi.mock("../components/favorites/FolderSelector", () => ({
  default: () => null,
}));

class MockDate extends Date {
  constructor(...args: ConstructorParameters<DateConstructor>) {
    if (args.length < 1) {
      super("2026-05-08T12:00:00Z");
      return;
    }

    super(...args);
  }

  static now() {
    return new realDate("2026-05-08T12:00:00Z").getTime();
  }

  static parse = realDate.parse;
  static UTC = realDate.UTC;
}

let intersectionCallback: IntersectionObserverCallback | null = null;

function triggerIntersection(isIntersecting = true) {
  if (!intersectionCallback) {
    throw new Error("IntersectionObserver was not initialized");
  }

  intersectionCallback(
    [
      {
        isIntersecting,
        target: document.createElement("div"),
        intersectionRatio: isIntersecting ? 1 : 0,
        time: 0,
        boundingClientRect: {} as DOMRectReadOnly,
        intersectionRect: {} as DOMRectReadOnly,
        rootBounds: null,
      } as IntersectionObserverEntry,
    ],
    {} as IntersectionObserver,
  );
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

function buildResult(id = "1"): GenerationResult {
  const imageIdPrefix = id === "1" ? "image" : `image-${id}`;
  const fullPrefix = id === "1" ? "/tmp/full" : `/tmp/full-${id}`;
  const thumbPrefix = id === "1" ? "/tmp/thumb" : `/tmp/thumb-${id}`;

  return {
    generation: {
      id: `generation-${id}`,
      prompt: `Moonlit observatory ${id}`,
      engine: "gpt-image-2",
      request_kind: "generate",
      size: "1024x1024",
      quality: "auto",
      background: "auto",
      output_format: "png",
      output_compression: 100,
      moderation: "auto",
      input_fidelity: "high",
      image_count: 2,
      source_image_count: 0,
      source_image_paths: [],
      status: "completed",
      created_at: "2026-05-07T00:00:00Z",
      deleted_at: null,
    },
    images: [
      {
        id: `${imageIdPrefix}-1`,
        generation_id: `generation-${id}`,
        file_path: `${fullPrefix}-1.png`,
        thumbnail_path: `${thumbPrefix}-1.png`,
        width: 1024,
        height: 1024,
        file_size: 1024,
      },
      {
        id: `${imageIdPrefix}-2`,
        generation_id: `generation-${id}`,
        file_path: `${fullPrefix}-2.png`,
        thumbnail_path: `${thumbPrefix}-2.png`,
        width: 1536,
        height: 1024,
        file_size: 2048,
      },
    ],
  };
}

describe("GalleryPage", () => {
  beforeEach(() => {
    useUIStore.setState({ lightbox: null, folderSelectorImageId: null });
    searchGenerations.mockReset();
    deleteGeneration.mockReset();
    setActiveConversationId.mockReset();
    navigate.mockReset();
    intersectionCallback = null;
    localStorage.clear();

    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn((callback: IntersectionObserverCallback) => {
        intersectionCallback = callback;
        return {
          observe: vi.fn(),
          unobserve: vi.fn(),
          disconnect: vi.fn(),
          root: null,
          rootMargin: "",
          thresholds: [],
          takeRecords: vi.fn(),
        };
      }),
    );

    searchGenerations.mockResolvedValue({
      generations: [],
      total: 0,
      page: 1,
      page_size: 20,
    });

    vi.stubGlobal("Date", MockDate);
  });

  it("shows a retryable failure instead of an empty collection and preserves the query", async () => {
    searchGenerations.mockRejectedValueOnce(new Error("offline"));
    render(<GalleryPage />);
    await screen.findByRole("alert");
    expect(screen.queryByTestId("empty-state")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("gallery.search"), { target: { value: "moon" } });
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.retry" }));
    await waitFor(() => expect(searchGenerations).toHaveBeenLastCalledWith("moon", 1, false, {}, undefined));
  });

  it("searches with prompt, model, and a preset date range", async () => {
    render(<GalleryPage />);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenCalledWith(undefined, 1, false, {}, undefined);
    });

    fireEvent.change(screen.getByLabelText("gallery.filterModel"), {
      target: { value: "gpt-image-2" },
    });
    fireEvent.click(screen.getByRole("button", { name: /gallery.filterCreatedRange/i }));
    fireEvent.click(screen.getByRole("button", { name: "gallery.rangePresetLast7Days" }));
    fireEvent.change(screen.getByPlaceholderText("gallery.search"), {
      target: { value: "sunrise" },
    });
    fireEvent.click(screen.getByRole("button", { name: "gallery.applyFilters" }));

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith("sunrise", 1, false, {
        model: "gpt-image-2",
        created_from: "2026-05-02",
        created_to: "2026-05-08",
      }, undefined);
    });

    expect(screen.queryByLabelText("gallery.filterStatus")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("gallery.filterQuality")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("gallery.filterSources")).not.toBeInTheDocument();
  });

  it("searches with the current query and filters when pressing Enter", async () => {
    render(<GalleryPage />);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenCalledWith(undefined, 1, false, {}, undefined);
    });

    fireEvent.click(screen.getByRole("button", { name: /gallery.filterCreatedRange/i }));
    fireEvent.click(screen.getByRole("button", { name: "gallery.rangePresetThisMonth" }));
    fireEvent.change(screen.getByPlaceholderText("gallery.search"), {
      target: { value: "nebula" },
    });
    fireEvent.keyDown(screen.getByPlaceholderText("gallery.search"), {
      key: "Enter",
    });

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith("nebula", 1, false, {
        created_from: "2026-05-01",
        created_to: "2026-05-31",
      }, undefined);
    });
  });

  it("compacts date range filters through the gallery search action", async () => {
    render(<GalleryPage />);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenCalledWith(undefined, 1, false, {}, undefined);
    });

    fireEvent.click(screen.getByRole("button", { name: /gallery.filterCreatedRange/i }));
    fireEvent.click(screen.getByRole("button", { name: "gallery.rangePresetToday" }));
    fireEvent.click(screen.getByRole("button", { name: "gallery.rangePresetClear" }));
    fireEvent.click(screen.getByRole("button", { name: "gallery.applyFilters" }));

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 1, false, {}, undefined);
    });
  });

  it("enables reset when filters are active and searches with cleared filters", async () => {
    render(<GalleryPage />);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenCalledWith(undefined, 1, false, {}, undefined);
    });

    const resetButton = screen.getByRole("button", {
      name: "gallery.resetFilters",
    });
    expect(resetButton).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /gallery.filterCreatedRange/i }));
    fireEvent.click(screen.getByRole("button", { name: "gallery.rangePresetToday" }));
    expect(resetButton).toBeEnabled();

    fireEvent.click(resetButton);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 1, false, {}, undefined);
    });
    const dateTrigger = screen.getByRole("button", { name: /gallery.filterCreatedRange.*gallery.rangeAllTime/i });
    expect(dateTrigger).toHaveTextContent("gallery.rangeAllTime");
    expect(dateTrigger).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("reset clears an active text query", async () => {
    render(<GalleryPage />);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenCalledWith(undefined, 1, false, {}, undefined);
    });

    const searchInput = screen.getByPlaceholderText("gallery.search");
    const resetButton = screen.getByRole("button", {
      name: "gallery.resetFilters",
    });

    fireEvent.change(searchInput, {
      target: { value: "portrait" },
    });
    expect(resetButton).toBeEnabled();

    fireEvent.click(resetButton);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 1, false, {}, undefined);
    });
    expect(searchInput).toHaveValue("");
  });

  it("keeps the latest manual search results when an older search resolves last", async () => {
    const firstSearch = createDeferred<{
      generations: GenerationResult[];
      total: number;
      page: number;
      page_size: number;
    }>();
    const secondSearch = createDeferred<{
      generations: GenerationResult[];
      total: number;
      page: number;
      page_size: number;
    }>();
    searchGenerations
      .mockResolvedValueOnce({
        generations: [],
        total: 0,
        page: 1,
        page_size: 20,
      })
      .mockReturnValueOnce(firstSearch.promise)
      .mockReturnValueOnce(secondSearch.promise);

    render(<GalleryPage />);

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenCalledWith(undefined, 1, false, {}, undefined);
    });

    const searchInput = screen.getByPlaceholderText("gallery.search");
    fireEvent.change(searchInput, { target: { value: "old query" } });
    fireEvent.click(screen.getByRole("button", { name: "gallery.applyFilters" }));

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith("old query", 1, false, {}, undefined);
    });

    fireEvent.change(searchInput, { target: { value: "new query" } });
    fireEvent.click(screen.getByRole("button", { name: "gallery.applyFilters" }));

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith("new query", 1, false, {}, undefined);
    });

    await act(async () => {
      secondSearch.resolve({
        generations: [buildResult("new")],
        total: 1,
        page: 1,
        page_size: 20,
      });
    });
    expect(screen.getByRole("button", { name: "Open preview generation-new" })).toBeInTheDocument();

    await act(async () => {
      firstSearch.resolve({
        generations: [buildResult("old")],
        total: 1,
        page: 1,
        page_size: 20,
      });
    });

    expect(screen.getByRole("button", { name: "Open preview generation-new" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open preview generation-old" })).not.toBeInTheDocument();
  });

  it("collapses selected records without exposing the group cover to batch operations", async () => {
    searchGenerations.mockResolvedValueOnce({ generations: [buildResult("1"), buildResult("2")], total: 2, page: 1, page_size: 20 });
    render(<GalleryPage />);
    await screen.findByRole("button", { name: "Open preview generation-1" });
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.select" }));
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.selectVisible" }));
    fireEvent.click(screen.getByRole("button", { name: "collectionDesign.group" }));
    expect(screen.queryByRole("button", { name: "Open preview generation-2" })).not.toBeInTheDocument();
    expect(screen.getByTestId("grid")).toHaveAttribute("data-selected", "");
    expect(screen.getByRole("button", { name: "studio.collection.select" })).toBeDisabled();
    expect(deleteGeneration).not.toHaveBeenCalled();
  });

  it("opens the shared lightbox from a gallery image with all result images", async () => {
    searchGenerations.mockResolvedValueOnce({
      generations: [buildResult()],
      total: 1,
      page: 1,
      page_size: 20,
    });

    render(<GalleryPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", {
      name: "Open preview generation-1",
    }));

    expect(screen.getByTestId("lightbox-index")).toHaveTextContent("1");
    expect(screen.getAllByTestId("lightbox-image")).toHaveLength(2);
    expect(screen.getAllByTestId("lightbox-image")[0]).toHaveTextContent(
      "image-1:generation-1:/tmp/full-1.png:/tmp/thumb-1.png",
    );
    expect(screen.getAllByTestId("lightbox-image")[1]).toHaveTextContent(
      "image-2:generation-1:/tmp/full-2.png:/tmp/thumb-2.png",
    );
  });

  it("opens the shared lightbox from the detail panel image", async () => {
    searchGenerations.mockResolvedValueOnce({
      generations: [buildResult()],
      total: 1,
      page: 1,
      page_size: 20,
    });

    render(<GalleryPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", {
      name: "Open detail generation-1",
    }));
    fireEvent.click(screen.getByRole("button", {
      name: "Preview detail generation-1",
    }));

    expect(screen.getByTestId("lightbox-index")).toHaveTextContent("0");
    expect(screen.getAllByTestId("lightbox-image")).toHaveLength(2);
  });

  it("keeps batch record selection separate from details and preview", async () => {
    searchGenerations.mockResolvedValueOnce({ generations: [buildResult("1"), buildResult("2")], total: 20, page: 1, page_size: 20 });
    render(<GalleryPage />);
    await screen.findByTestId("grid");
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.select" }));
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.selectVisible" }));
    expect(screen.getByTestId("grid")).toHaveAttribute("data-selected", "generation-1,generation-2");
    fireEvent.click(screen.getByRole("button", { name: "Open detail generation-1" }));
    fireEvent.click(screen.getByRole("button", { name: "Open preview generation-2" }));
    expect(screen.getByTestId("grid")).toHaveAttribute("data-selected", "generation-1,generation-2");
    expect(searchGenerations).toHaveBeenCalledTimes(1);
  });

  it("selects only displayed records when the backend includes failed generations without images", async () => {
    const failed = { ...buildResult("failed"), images: [], generation: { ...buildResult("failed").generation, status: "failed" as const } };
    searchGenerations.mockResolvedValueOnce({ generations: [failed, buildResult("visible")], total: 2, page: 1, page_size: 20 });
    render(<GalleryPage />);
    await screen.findByTestId("grid");
    expect(screen.queryByRole("button", { name: "studio.collection.selectVisible" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.select" }));
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.selectVisible" }));
    expect(screen.getByTestId("grid")).toHaveAttribute("data-selected", "generation-visible");
    expect(screen.queryByRole("button", { name: "Open preview generation-failed" })).not.toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("refills the loaded boundary after deleting a record without duplicating rows", async () => {
    searchGenerations.mockResolvedValueOnce({ generations: [buildResult("1"), buildResult("2"), buildResult("3")], total: 6, page: 1, page_size: 3 }).mockResolvedValueOnce({ generations: [buildResult("2"), buildResult("3"), buildResult("4")], total: 5, page: 1, page_size: 3 });
    deleteGeneration.mockResolvedValueOnce(undefined);
    render(<GalleryPage />);
    await screen.findByTestId("grid");
    fireEvent.click(screen.getByRole("button", { name: "Open detail generation-1" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete record" }));
    expect(deleteGeneration).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.bulkDelete" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Open preview generation-1" })).not.toBeInTheDocument());
    await act(async () => triggerIntersection());
    expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 1, false, {}, undefined);
    expect(screen.getAllByRole("button", { name: /Open preview generation-/ })).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Open preview generation-4" })).toBeInTheDocument();
  });

  it("keeps a deleted generation out of an overlapping replacement search", async () => {
    const oldRows = { generations: [buildResult("1"), buildResult("2")], total: 2, page: 1, page_size: 20 };
    let finishOld!: (value: typeof oldRows) => void;
    searchGenerations.mockResolvedValueOnce(oldRows)
      .mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
      .mockResolvedValue({ ...oldRows, generations: [buildResult("2")], total: 1 });
    render(<GalleryPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Open detail generation-1" }));
    fireEvent.change(screen.getByPlaceholderText("gallery.search"), { target: { value: "filtered" } });
    fireEvent.keyDown(screen.getByPlaceholderText("gallery.search"), { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Delete record" }));
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.bulkDelete" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Open preview generation-1" })).not.toBeInTheDocument());
    await act(async () => finishOld(oldRows));
    expect(screen.queryByRole("button", { name: "Open preview generation-1" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open preview generation-2" })).toBeInTheDocument();
    expect(searchGenerations).toHaveBeenLastCalledWith("filtered", 1, false, {}, undefined);
  });

  it("resumes from the shifted first page after deleting the only loaded record mid-append", async () => {
    const initial = { generations: [buildResult("1")], total: 3, page: 1, page_size: 1 };
    const pending = createDeferred<typeof initial>();
    searchGenerations.mockResolvedValueOnce(initial)
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValueOnce({ ...initial, generations: [buildResult("2")], total: 2 });
    render(<GalleryPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Open detail generation-1" }));
    await act(async () => triggerIntersection());
    expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 2, false, {}, undefined);
    fireEvent.click(screen.getByRole("button", { name: "Delete record" }));
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.bulkDelete" }));
    await waitFor(() => expect(screen.queryByTestId("grid")).not.toBeInTheDocument());
    await act(async () => pending.resolve({ ...initial, page: 2, generations: [buildResult("2")] }));
    await act(async () => triggerIntersection());
    expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 1, false, {}, undefined);
    expect(await screen.findByRole("button", { name: "Open preview generation-2" })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("paginates the submitted search even while a new draft is being typed", async () => {
    searchGenerations.mockResolvedValueOnce({ generations: [buildResult("1")], total: 2, page: 1, page_size: 1 }).mockResolvedValueOnce({ generations: [buildResult("2")], total: 2, page: 2, page_size: 1 });
    render(<GalleryPage />);
    await screen.findByTestId("grid");
    fireEvent.change(screen.getByPlaceholderText("gallery.search"), { target: { value: "unsent draft" } });
    await act(async () => triggerIntersection());
    expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 2, false, {}, undefined);
  });

  it("loads the next gallery page when the waterfall sentinel becomes visible", async () => {
    searchGenerations
      .mockResolvedValueOnce({
        generations: [buildResult("1")],
        total: 2,
        page: 1,
        page_size: 1,
      })
      .mockResolvedValueOnce({
        generations: [buildResult("2")],
        total: 2,
        page: 2,
        page_size: 1,
      });

    render(<GalleryPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Open preview generation-1" })).toBeInTheDocument();
    });

    await act(async () => {
      triggerIntersection();
    });

    await waitFor(() => {
      expect(searchGenerations).toHaveBeenLastCalledWith(undefined, 2, false, {}, undefined);
    });

    expect(screen.getByRole("button", { name: "Open preview generation-1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open preview generation-2" })).toBeInTheDocument();
  });

  it("switches gallery images between waterfall and list display modes", async () => {
    searchGenerations.mockResolvedValueOnce({
      generations: [buildResult()],
      total: 1,
      page: 1,
      page_size: 20,
    });

    render(<GalleryPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toHaveAttribute(
        "data-view-mode",
        "masonry",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "gallery.viewModeList" }));

    expect(screen.getByTestId("grid")).toHaveAttribute("data-view-mode", "list");

    fireEvent.click(screen.getByRole("button", { name: "gallery.viewModeMasonry" }));

    expect(screen.getByTestId("grid")).toHaveAttribute(
      "data-view-mode",
      "masonry",
    );
  });

  it("restores the saved gallery display mode on remount", async () => {
    searchGenerations
      .mockResolvedValueOnce({
        generations: [buildResult()],
        total: 1,
        page: 1,
        page_size: 20,
      })
      .mockResolvedValueOnce({
        generations: [buildResult()],
        total: 1,
        page: 1,
        page_size: 20,
      });

    const { unmount } = render(<GalleryPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toHaveAttribute(
        "data-view-mode",
        "masonry",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "gallery.viewModeList" }));

    expect(localStorage.getItem("astro-gallery-view-mode")).toBe("list");

    unmount();
    render(<GalleryPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toHaveAttribute(
        "data-view-mode",
        "list",
      );
    });
  });
});
