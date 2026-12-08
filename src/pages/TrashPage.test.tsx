import { MemoryRouter } from "react-router-dom";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import TrashPage from "./TrashPage";

const restoreGeneration = vi.fn();
const permanentlyDeleteGeneration = vi.fn();
const searchGenerations = vi.fn();
const getTrashSettings = vi.fn();
const refreshConversations = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { days?: number; name?: string; destination?: string }) =>
      key === "trash.autoDeleteNotice"
        ? `Deleted images are permanently deleted after ${options?.days} days`
        : options?.destination ?? (options?.name ? key + " " + options.name : key),
  }),
}));

vi.mock("../lib/api", () => ({
  getTrashSettings: (...args: unknown[]) => getTrashSettings(...args),
  permanentlyDeleteGeneration: (...args: unknown[]) =>
    permanentlyDeleteGeneration(...args),
  restoreGeneration: (...args: unknown[]) => restoreGeneration(...args),
  searchGenerations: (...args: unknown[]) => searchGenerations(...args),
}));

vi.mock("../components/layout/AppLayout", () => ({
  useLayoutContext: () => ({
    refreshConversations,
  }),
}));

vi.mock("../components/gallery/EmptyCollectionState", () => ({
  default: () => <div data-testid="empty-state" />,
}));

vi.mock("../components/gallery/GenerationGrid", () => ({
  default: ({ onSelect }: { onSelect: (value: unknown) => void }) => (
    <button
      onClick={() =>
        onSelect({
          generation: {
            id: "generation-1",
            prompt: "Restorable prompt",
            created_at: "2026-04-26T00:00:00Z",
            deleted_at: "2026-04-26T01:00:00Z",
          },
          images: [],
        })
      }
    >
      Select generation
    </button>
  ),
}));

vi.mock("../components/gallery/PaginationControls", () => ({
  default: () => null,
}));

vi.mock("../components/gallery/GenerationDetailPanel", () => ({
  default: ({
    onRestore,
    onDelete,
  }: {
    onRestore: (generationId: string) => void;
    onDelete: (generationId: string) => void;
  }) => (
    <>
      <button onClick={() => onRestore("generation-1")}>Restore image</button>
      <button onClick={() => onDelete("generation-1")}>Delete image</button>
    </>
  ),
}));

describe("TrashPage", () => {
  beforeEach(() => {
    permanentlyDeleteGeneration.mockReset();
    restoreGeneration.mockReset();
    searchGenerations.mockReset();
    getTrashSettings.mockReset();
    refreshConversations.mockReset();

    restoreGeneration.mockResolvedValue(undefined);
    getTrashSettings.mockResolvedValue({ retention_days: 30 });
    searchGenerations.mockResolvedValue({
      generations: [
        {
          generation: {
            id: "generation-1",
            prompt: "Restorable prompt",
            created_at: "2026-04-26T00:00:00Z",
            deleted_at: "2026-04-26T01:00:00Z",
          },
          images: [],
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
  });

  it("limits confirmed batch deletion to records visible in the image grid", async () => {
    permanentlyDeleteGeneration.mockReset().mockResolvedValue(undefined);
    searchGenerations.mockResolvedValue({
      generations: [
        { generation: { id: "visible" }, images: [{ id: "image" }] },
        { generation: { id: "no-image" }, images: [] },
      ], page: 1, page_size: 20, total: 2,
    });
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    await screen.findByText("Select generation");
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.select" }));
    fireEvent.click(await screen.findByRole("button", { name: "studio.collection.selectVisible" }));
    fireEvent.click(screen.getByRole("button", { name: "trash.bulkPurge" }));
    expect(permanentlyDeleteGeneration).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "studio.collection.confirmBatch" }));
    await waitFor(() => expect(permanentlyDeleteGeneration.mock.calls).toEqual([["visible"]]));
  });

  it("requires confirmation before permanently deleting and prevents duplicate requests", async () => {
    permanentlyDeleteGeneration.mockReturnValue(new Promise(() => {}));
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Select generation"));
    fireEvent.click(screen.getByText("Delete image"));
    expect(permanentlyDeleteGeneration).not.toHaveBeenCalled();
    const confirm = screen.getByRole("button", { name: "trash.deleteNow" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(permanentlyDeleteGeneration).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();
  });

  it("ignores a stale search that finishes after the latest result", async () => {
    let resolveOld!: (value: unknown) => void;
    searchGenerations.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    fireEvent.change(screen.getByPlaceholderText("trash.search"), {
      target: { value: "latest" },
    });
    fireEvent.keyDown(screen.getByPlaceholderText("trash.search"), {
      key: "Enter",
    });
    await screen.findByText("Select generation");
    await act(async () =>
      resolveOld({ generations: [], total: 0, page: 1, page_size: 20 }),
    );
    expect(screen.getByText("Select generation")).toBeInTheDocument();
  });

  it("refreshes the latest applied search after a pending restore", async () => {
    let resolveRestore!: () => void;
    restoreGeneration.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveRestore = resolve;
      }),
    );
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Select generation"));
    fireEvent.click(screen.getByText("Restore image"));
    const search = screen.getByPlaceholderText("trash.search");
    fireEvent.change(search, { target: { value: "latest" } });
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() =>
      expect(searchGenerations).toHaveBeenLastCalledWith("latest", 1, true),
    );
    fireEvent.change(search, { target: { value: "not submitted" } });
    await act(async () => resolveRestore());
    expect(searchGenerations).toHaveBeenLastCalledWith("latest", 1, true);
  });

  it("starts a fresh read after restoring while the same search is in flight", async () => {
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Select generation"));
    let finishOld!: (value: unknown) => void;
    searchGenerations.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    fireEvent.keyDown(screen.getByPlaceholderText("trash.search"), { key: "Enter" });
    await waitFor(() => expect(searchGenerations).toHaveBeenCalledTimes(2));
    searchGenerations.mockResolvedValue({ generations: [], total: 0, page: 1, page_size: 20 });
    fireEvent.click(screen.getByText("Restore image"));
    await screen.findByTestId("empty-state");
    await act(async () => finishOld({
      generations: [{ generation: { id: "generation-1" }, images: [] }], total: 1, page: 1, page_size: 20,
    }));
    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
  });

  it("returns focus to the search anchor after restoring a record", async () => {
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Select generation"));
    const restore = screen.getByText("Restore image");
    restore.focus();
    fireEvent.click(restore);
    await waitFor(() => expect(screen.getByPlaceholderText("trash.search")).toHaveFocus());
  });

  it("consumes restoration focus once and does not steal focus on later loading", async () => {
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Select generation"));
    fireEvent.click(screen.getByText("Restore image"));
    const search = screen.getByPlaceholderText("trash.search");
    await waitFor(() => expect(search).toHaveFocus());
    const submit = screen.getByRole("button", { name: "trash.search" });
    submit.focus();
    fireEvent.click(submit);
    await waitFor(() => expect(searchGenerations).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(submit).toHaveFocus());
    restoreGeneration.mockRejectedValueOnce(new Error("failed"));
    fireEvent.click(await screen.findByText("Select generation"));
    const restore = screen.getByText("Restore image");
    restore.focus();
    fireEvent.click(restore);
    await screen.findByRole("alert");
    expect(restore).toHaveFocus();
  });

  it("refreshes the conversation history immediately after restoring", async () => {
    restoreGeneration.mockResolvedValueOnce(["Campaign", "Sunset"]);
    render(<MemoryRouter><TrashPage /></MemoryRouter>);

    fireEvent.click(await screen.findByText("Select generation"));
    fireEvent.click(screen.getByText("Restore image"));

    await waitFor(() => {
      expect(restoreGeneration).toHaveBeenCalledWith("generation-1");
      expect(screen.getByRole("status")).toHaveTextContent("library.projectDestination Campaign / library.conversationDestination Sunset");
      expect(screen.getByRole("link", { name: "trash.settingsHint" })).toHaveAttribute("href", "/settings?tab=general#trash-retention");
      expect(refreshConversations).toHaveBeenCalledTimes(1);
    });
  });
  it("shows the canvas and recipe locations that block permanent deletion", async () => {
    permanentlyDeleteGeneration.mockRejectedValueOnce("Asset is still in use:\nCanvas: Mood board (canvas-1), object image-1\nRecipe: generation-2 (generations)");
    render(<MemoryRouter><TrashPage /></MemoryRouter>);
    fireEvent.click(await screen.findByText("Select generation"));
    fireEvent.click(screen.getByText("Delete image"));
    fireEvent.click(screen.getByRole("button", { name: "trash.deleteNow" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Canvas: Mood board (canvas-1), object image-1"));
    expect(screen.getByRole("alert")).toHaveTextContent("Recipe: generation-2 (generations)");
    expect(refreshConversations).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

});
