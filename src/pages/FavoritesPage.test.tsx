import { useUIStore } from "../lib/store";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FavoritesPage from "./FavoritesPage";
import type { GenerationResult } from "../types";
import { ROUTES } from "../app/routes/contracts";

const deleteGeneration = vi.fn();
const deletePromptFavorite = vi.fn();
const getFavoriteImages = vi.fn();
const getPromptFavorites = vi.fn();
const navigate = vi.fn();
const getFolders = vi.fn();
const getPromptFolders = vi.fn();
const savePendingEditSources = vi.fn();
const setActiveConversationId = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../lib/api", () => ({
  deleteGeneration: (...args: unknown[]) => deleteGeneration(...args),
  deletePromptFavorite: (...args: unknown[]) => deletePromptFavorite(...args),
  getFavoriteImages: (...args: unknown[]) => getFavoriteImages(...args),
  getPromptFavorites: (...args: unknown[]) => getPromptFavorites(...args),
  getFolders: () => getFolders(),
  getPromptFolders: () => getPromptFolders(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigate,
}));

vi.mock("../lib/editSources", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/editSources")>();
  return {
    ...actual,
    savePendingEditSources: (...args: unknown[]) =>
      savePendingEditSources(...args),
  };
});

vi.mock("../components/layout/AppLayout", () => ({
  useLayoutContext: () => ({
    setActiveConversationId,
  }),
}));

vi.mock("../components/gallery/GenerationGrid", () => ({
  default: ({
    results,
    viewMode,
    onPreview,
    onSelect,
  }: {
    results: GenerationResult[];
    viewMode?: "masonry" | "list";
    onPreview?: (result: GenerationResult, imageIndex: number) => void;
    onSelect: (result: GenerationResult) => void;
  }) => (
    <div data-testid="grid" data-view-mode={viewMode}>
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
  }: {
    result: GenerationResult;
    onPreview?: (imageIndex: number) => void;
  }) => (
    <div data-testid="detail-panel">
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
    onEditImage,
  }: {
    images: Array<{
      imageId: string;
      generationId: string;
      path: string;
      thumbnailPath?: string;
    }>;
    initialIndex: number;
    onEditImage?: (image: {
      imageId: string;
      generationId: string;
      path: string;
      thumbnailPath?: string;
    }) => void;
  }) => (
    <div data-testid="lightbox">
      <span data-testid="lightbox-index">{initialIndex}</span>
      {images.map((image) => (
        <span key={image.imageId} data-testid="lightbox-image">
          {image.imageId}:{image.generationId}:{image.path}:
          {image.thumbnailPath}
        </span>
      ))}
      {images[initialIndex] && (
        <button onClick={() => onEditImage?.(images[initialIndex])}>
          Edit lightbox image
        </button>
      )}
    </div>
  ),
}));

vi.mock("../components/gallery/PaginationControls", () => ({
  default: () => null,
}));

vi.mock("../components/favorites/FolderSelector", () => ({
  default: () => null,
}));

vi.mock("../components/favorites/PromptFolderSelector", () => ({
  default: () => null,
}));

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

function buildResult(id = "1"): GenerationResult {
  const imageIdPrefix = id === "1" ? "image" : `image-${id}`;
  const fullPrefix =
    id === "1" ? "/tmp/favorite-full" : `/tmp/favorite-full-${id}`;
  const thumbPrefix =
    id === "1" ? "/tmp/favorite-thumb" : `/tmp/favorite-thumb-${id}`;

  return {
    generation: {
      id: `generation-${id}`,
      prompt: `Favorite observatory ${id}`,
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

describe("FavoritesPage", () => {
  beforeEach(() => {
    useUIStore.setState({ lightbox: null, folderSelectorImageId: null });
    deleteGeneration.mockReset();
    deletePromptFavorite.mockReset();
    getFavoriteImages.mockReset();
    getPromptFavorites.mockReset();
    navigate.mockReset();
    getFolders.mockReset().mockResolvedValue([]);
    getPromptFolders.mockReset().mockResolvedValue([]);
    savePendingEditSources.mockReset();
    setActiveConversationId.mockReset();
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

    getFavoriteImages.mockResolvedValue({
      generations: [buildResult()],
      total: 1,
      page: 1,
      page_size: 20,
    });
    getPromptFavorites.mockResolvedValue([]);
  });

  it("clears a submitted search rather than reusing the previous query", async () => {
    render(<FavoritesPage />);
    await waitFor(() => expect(getFavoriteImages).toHaveBeenCalled());
    const input = screen.getByPlaceholderText("favorites.search");
    fireEvent.change(input, { target: { value: "moon" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(getFavoriteImages).toHaveBeenLastCalledWith(undefined, "moon", 1));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(getFavoriteImages).toHaveBeenLastCalledWith(undefined, undefined, 1));
  });

  it("retries the submitted search without applying or losing newer edits", async () => {
    getFavoriteImages.mockRejectedValueOnce(new Error("offline"));
    render(<FavoritesPage />);
    await screen.findByRole("alert");
    const input = screen.getByPlaceholderText("favorites.search");
    fireEvent.change(input, { target: { value: "unsubmitted" } });
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.retry" }));
    await waitFor(() => expect(getFavoriteImages).toHaveBeenCalledTimes(2));
    expect(getFavoriteImages).toHaveBeenLastCalledWith(undefined, undefined, 1);
    expect(input).toHaveValue("unsubmitted");
  });

  it.each(["images", "prompts"])("retries only the failed %s folders without discarding results", async kind => {
    const read = kind === "images" ? getFolders : getPromptFolders;
    read.mockRejectedValueOnce(new Error("offline")).mockResolvedValue([{ id: "f", name: "Studio" }]);
    render(<FavoritesPage />);
    await screen.findByTestId("grid");
    if (kind === "prompts") {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /favorites.promptsTab/ }));
    }
    expect(await screen.findByRole("alert")).toHaveTextContent("studio.folder.loadFailed");
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.retry" }));
    expect(await screen.findByRole("option", { name: "Studio" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getFavoriteImages).toHaveBeenCalledOnce();
    expect(getPromptFavorites).toHaveBeenCalledOnce();
  });

  it("retries both the folder list and the image list from a single error message", async () => {
    getFolders.mockRejectedValueOnce(new Error("offline"));
    getFavoriteImages.mockRejectedValueOnce(new Error("offline"));
    render(<FavoritesPage />);
    const alert = await screen.findByRole("alert");
    fireEvent.click(within(alert).getByRole("button", { name: "studio.collection.retry" }));
    await screen.findByTestId("grid");
    expect(getFolders).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reports a prompt clipboard failure without showing copied success", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
    getPromptFavorites.mockResolvedValue([{ id: "prompt-1", prompt: "A blue moon", updated_at: "2026-01-01T00:00:00Z" }]);
    render(<FavoritesPage />);
    fireEvent.click(await screen.findByRole("button", { name: /favorites.promptsTab · 1/ }));
    await screen.findByText("A blue moon");
    fireEvent.click(screen.getByRole("button", { name: "favorites.copyPrompt" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("studio.copyFailed");
    expect(screen.queryByRole("button", { name: "favorites.copiedPrompt" })).not.toBeInTheDocument();
  });

  it("confirms permanent prompt removal before deleting", async () => {
    getPromptFavorites.mockResolvedValue([{ id: "prompt-1", prompt: "A blue moon", updated_at: "2026-01-01T00:00:00Z" }]);
    render(<FavoritesPage />);
    fireEvent.click(await screen.findByRole("button", { name: /favorites.promptsTab · 1/ }));
    await screen.findByText("A blue moon");
    fireEvent.click(screen.getByRole("button", { name: "library.more" }));
    fireEvent.click(screen.getByRole("button", { name: "favorites.deletePrompt" }));
    expect(deletePromptFavorite).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "favorites.deletePrompt" }));
    await waitFor(() => expect(deletePromptFavorite).toHaveBeenCalledWith("prompt-1"));
  });

  it("opens the shared lightbox from a favorite image with all result images", async () => {
    render(<FavoritesPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open preview generation-1",
      }),
    );

    expect(screen.getByTestId("lightbox-index")).toHaveTextContent("1");
    expect(screen.getAllByTestId("lightbox-image")).toHaveLength(2);
    expect(screen.getAllByTestId("lightbox-image")[0]).toHaveTextContent(
      "image-1:generation-1:/tmp/favorite-full-1.png:/tmp/favorite-thumb-1.png",
    );
  });

  it("opens the shared lightbox from the favorite detail panel image", async () => {
    render(<FavoritesPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open detail generation-1",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Preview detail generation-1",
      }),
    );

    expect(screen.getByTestId("lightbox-index")).toHaveTextContent("0");
    expect(screen.getAllByTestId("lightbox-image")).toHaveLength(2);
  });

  it("uses a favorite lightbox image as an edit source", async () => {
    render(<FavoritesPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Open preview generation-1",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Edit lightbox image" }),
    );

    expect(savePendingEditSources).toHaveBeenCalledWith([
      {
        id: "image-2:/tmp/favorite-full-2.png",
        path: "/tmp/favorite-full-2.png",
        label: "favorite-full-2.png",
        imageId: "image-2",
        generationId: "generation-1",
      },
    ]);
    expect(setActiveConversationId).toHaveBeenCalledWith(null);
    expect(navigate).toHaveBeenCalledWith(ROUTES.generate);
  });

  it("loads the next favorites image page when the waterfall sentinel becomes visible", async () => {
    getFavoriteImages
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

    render(<FavoritesPage />);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Open preview generation-1" }),
      ).toBeInTheDocument();
    });

    await waitFor(() => expect(intersectionCallback).not.toBeNull());

    await act(async () => {
      triggerIntersection();
    });

    await waitFor(() => {
      expect(getFavoriteImages).toHaveBeenLastCalledWith(
        undefined,
        undefined,
        2,
      );
    });

    expect(
      screen.getByRole("button", { name: "Open preview generation-1" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open preview generation-2" }),
    ).toBeInTheDocument();
  });

  it("switches favorite images between waterfall and list display modes", async () => {
    render(<FavoritesPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toHaveAttribute(
        "data-view-mode",
        "masonry",
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "gallery.viewModeList" }),
    );

    expect(screen.getByTestId("grid")).toHaveAttribute(
      "data-view-mode",
      "list",
    );

    fireEvent.click(
      screen.getByRole("button", { name: "gallery.viewModeMasonry" }),
    );

    expect(screen.getByTestId("grid")).toHaveAttribute(
      "data-view-mode",
      "masonry",
    );
  });

  it("restores the saved favorite image display mode on remount", async () => {
    getFavoriteImages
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

    const { unmount } = render(<FavoritesPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toHaveAttribute(
        "data-view-mode",
        "masonry",
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "gallery.viewModeList" }),
    );

    expect(localStorage.getItem("astro-favorites-image-view-mode")).toBe(
      "list",
    );

    unmount();
    render(<FavoritesPage />);

    await waitFor(() => {
      expect(screen.getByTestId("grid")).toHaveAttribute(
        "data-view-mode",
        "list",
      );
    });
  });
});
