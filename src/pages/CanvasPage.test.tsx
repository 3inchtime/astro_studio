import * as designMode from "../features/promo/designMode";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { CanvasDocumentContent } from "../types";
import CanvasPage from "./CanvasPage";
import * as settingsCommands from "../features/settings/commands";
import { useCanvasGeneration } from "../features/canvas/useCanvasGeneration";
import { makeTarget } from "../features/promo/generation";
import promoFixture from "../../shared/fixtures/promo-document.v1.json";
import { useCanvasDocumentSession } from "../features/canvas/useCanvasDocumentSession";
import {
  waitForCanvasSaves,
  flushCanvasSaves,
} from "../lib/canvas/persistence";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

const listCanvasDocuments = vi.fn();
const createCanvasDocument = vi.fn();
const getCanvasDocument = vi.fn();
const saveCanvasDocument = vi.fn();
const saveCanvasExport = vi.fn();
const publishNodeFrame = vi.fn();
const readFrameDocument = vi.fn();
const savePromoImage = vi.fn();
vi.mock("../features/nodes/frameBridge", () => ({
  readFrameTarget: (search: string) => new URLSearchParams(search).get("nodeId") ? {scope:"s", nodeId:"n"} : null,
  readFrameDocument: (...args: unknown[]) => readFrameDocument(...args),
  bindFrameDocument: vi.fn(),
  readFrameInputs: () => [{id:"source-a",path:"/ref1.png"}, {id:"source-b",path:"/ref2.png"}],
  publishNodeFrame: (...args: unknown[]) => publishNodeFrame(...args),
}));
vi.mock("../features/promo/commands", async (original) => ({
  ...await original<typeof import("../features/promo/commands")>(),
  savePromoImage: (...args: unknown[]) => savePromoImage(...args),
}));
const editImage = vi.fn();
const cancelGenerationJob = vi.fn();
const getCanvasGenerationStatus = vi.fn().mockResolvedValue(null);
const generationCompleteListeners = new Set<() => void>();
const getImageModel = vi.fn();
const pickSourceImages = vi.fn();
const importCanvasAsset = vi.fn();
const exportCanvasFrame = vi.fn();
const readImageSize = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (
      key: string,
      options?: { count?: number; number?: number; zoom?: number },
    ) =>
      ({
        "canvas.title": "Infinite Canvas",
        "canvas.assetsTitle": "Canvas Assets",
        "canvas.assetsEmpty": "Create a project canvas to start sketching.",
        "canvas.emptyHint":
          "Sketch ideas, frame a region, and send that framed composition into image generation.",
        "canvas.generationTitle": "Generation",
        "canvas.generationEmpty":
          "Prompt controls and generated results will appear here.",
        "canvas.toolbarPlaceholder": "Canvas tools will live here",
        "canvas.newCanvas": "New Canvas",
        "canvas.importImage": "Import Image",
        "canvas.copySelection": "Copy",
        "canvas.pasteSelection": "Paste",
        "canvas.deleteSelection": "Delete",
        "canvas.bringForward": "Bring Forward",
        "canvas.sendBackward": "Send Backward",
        "canvas.bringToFront": "Bring to Front",
        "canvas.sendToBack": "Send to Back",
        "canvas.fitFrame": "Fit Frame",
        "canvas.fitSelection": "Fit Selection",
        "canvas.selectionCount": `${options?.count ?? 0} selected`,
        "canvas.zoomStatus": `${options?.zoom ?? 0}%`,
        "canvas.layersTitle": "Layers",
        "canvas.frameAspect": "Frame",
        "canvas.newLayer": "New Layer",
        "canvas.lockLayer": "Lock Layer",
        "canvas.unlockLayer": "Unlock Layer",
        "canvas.hideLayer": "Hide Layer",
        "canvas.showLayer": "Show Layer",
        "canvas.defaultLayerName": `Canvas Layer ${options?.number ?? 1}`,
        "canvas.tool.select": "Select",
        "canvas.tool.brush": "Brush",
        "canvas.tool.eraser": "Eraser",
        "canvas.tool.pan": "Pan",
        "canvas.tool.undo": "Undo",
        "canvas.tool.redo": "Redo",
        "canvas.tool.zoomIn": "Zoom In",
        "canvas.tool.zoomOut": "Zoom Out",
        "canvas.generate": "Generate",
        "canvas.promptPlaceholder":
          "Describe how to develop this framed sketch...",
        "canvas.noDocumentSelected":
          "Choose or create a canvas document to begin.",
        "canvas.loading": "Loading canvas...",
        "canvas.emptyStateTitle": "Start sketching",
        "canvas.emptyStateHint":
          "Use the bottom toolbar to draw, pan, and frame the region you want to send into generation.",
        "canvas.saveStatus.saved": "Saved",
        "canvas.saveStatus.saving": "Saving...",
        "canvas.saveStatus.dirty": "Unsaved",
        "canvas.saveStatus.error": "Save failed",
        "canvas.retrySave": "Retry save",
        "canvas.loadError": "Couldn't load this canvas.",
        "canvas.retryLoad": "Retry load",
        "canvas.generating": "Generating...",
        "canvas.resetImageAspect": "Reset aspect",
        "canvas.workspaceLabel": "Canvas workspace",
        "canvas.inspectorLabel": "Generation and layers",
        "canvas.assetCount": `${options?.count ?? 0} ${
          options?.count === 1 ? "canvas" : "canvases"
        }`,
        "canvas.promptLabel": "Generation prompt",
        "canvas.objectCount": `${options?.count ?? 0} ${
          options?.count === 1 ? "object" : "objects"
        }`,
        "generate.modelLabel": "Model",
      })[key] ?? key,
  }),
}));

vi.mock("../lib/api", () => ({
  listCanvasDocuments: (...args: unknown[]) => listCanvasDocuments(...args),
  createCanvasDocument: (...args: unknown[]) => createCanvasDocument(...args),
  getCanvasDocument: (...args: unknown[]) => getCanvasDocument(...args),
  saveCanvasDocument: (...args: unknown[]) => saveCanvasDocument(...args),
  saveCanvasExport: (...args: unknown[]) => saveCanvasExport(...args),
  cancelGenerationJob: (...args: unknown[]) => cancelGenerationJob(...args),
  editImage: (...args: unknown[]) => editImage(...args),
  getCanvasGenerationStatus: (...args: unknown[]) =>
    getCanvasGenerationStatus(...args),
  onGenerationJob: (handler: (event: unknown) => void) => {
    const notify = () => handler({ source_ref: {document_id: "canvas-1"}, client_request_id: "recover-request" });
    generationCompleteListeners.add(notify);
    return Promise.resolve(() => generationCompleteListeners.delete(notify));
  },
  onGenerationPartial: () => Promise.resolve(() => {}),
  onGenerationFailed: () => Promise.resolve(() => {}),
  onGenerationProgress: () => Promise.resolve(() => {}),
  getImageModel: (...args: unknown[]) => getImageModel(...args),
  hasTauriRuntime: () => true,
  pickSourceImages: (...args: unknown[]) => pickSourceImages(...args),
  importCanvasAsset: (...args: unknown[]) => importCanvasAsset(...args),
  toAssetUrl: (path: string) => path,
}));

vi.mock("../lib/canvas/export", () => ({
  exportCanvasFrame: (...args: unknown[]) => exportCanvasFrame(...args),
  readImageSize: (...args: unknown[]) => readImageSize(...args),
}));

vi.mock("../components/layout/AppLayout", () => ({
  useLayoutContext: () => ({
    activeProjectId: "project-1",
    activeConversationId: null,
    setActiveConversationId: vi.fn(),
    refreshConversations: vi.fn(),
  }),
}));

vi.mock("../components/canvas/CanvasStage", () => ({
  default: ({
    content,
    activeTool,
    selectedObjectIds,
    onSelectionChange,
    onMoveSelection,
    onStageSizeChange,
    onExport,
  }: {
    content: CanvasDocumentContent;
    activeTool: string;
    selectedObjectIds: string[];
    onSelectionChange: (ids: string[]) => void;
    onMoveSelection: (delta: { dx: number; dy: number }) => void;
    onStageSizeChange: (size: { width: number; height: number }) => void;
    onExport: () => Promise<string>;
  }) => (
    <div>
      <div>Canvas stage</div>
      <div>
        Canvas objects:{" "}
        {content.layers
          .flatMap((layer) => layer.objects.map((object) => object.id))
          .join(",") || "none"}
      </div>
      <div>Active tool: {activeTool}</div>
      <div>Selected objects: {selectedObjectIds.join(",") || "none"}</div>
      <button type="button" onClick={() => onSelectionChange(["image-1"])}>
        select image
      </button>
      <button type="button" onClick={() => onMoveSelection({ dx: 12, dy: 8 })}>
        move selection
      </button>
      <button
        type="button"
        onClick={() => onStageSizeChange({ width: 800, height: 600 })}
      >
        resize stage
      </button>
      <button type="button" onClick={() => void onExport()}>
        export stage
      </button>
    </div>
  ),
}));

function canvasDocumentWithImage() {
  return {
    id: "canvas-1",
    revision: 0,
    project_id: "project-1",
    name: "Mood board",
    document_path: "/tmp/canvas-1.json",
    preview_path: null,
    width: 1024,
    height: 1024,
    created_at: "2026-05-12T00:00:00Z",
    updated_at: "2026-05-12T00:00:00Z",
    deleted_at: null,
    content: {
      version: 1,
      viewport: { x: 0, y: 0, scale: 1 },
      frame: { x: 0, y: 0, width: 1024, height: 1024, aspect: "1:1" },
      layers: [
        {
          id: "layer-1",
          name: "Sketch",
          visible: true,
          locked: false,
          objects: [
            {
              type: "image" as const,
              id: "image-1",
              image_path: "/tmp/image-1.png",
              x: 100,
              y: 50,
              width: 100,
              height: 100,
              original_width: 100,
              original_height: 100,
              rotation: 0,
              opacity: 1,
            },
          ],
        },
      ],
    },
  };
}

function canvasDocumentWithTwoImages() {
  const document = canvasDocumentWithImage();
  const layer = document.content.layers[0];

  return {
    ...document,
    content: {
      ...document.content,
      layers: [
        {
          ...layer,
          objects: [
            ...layer.objects,
            {
              type: "image" as const,
              id: "image-2",
              image_path: "/tmp/image-2.png",
              x: 300,
              y: 200,
              width: 100,
              height: 100,
              original_width: 100,
              original_height: 100,
              rotation: 0,
              opacity: 1,
            },
          ],
        },
      ],
    },
  };
}

function canvasDocumentWithIdentity(
  documentId: string,
  name: string,
  objectId: string,
) {
  const document = canvasDocumentWithImage();
  const layer = document.content.layers[0];
  const image = layer.objects[0];

  return {
    ...document,
    id: documentId,
    name,
    document_path: `/tmp/${documentId}.json`,
    content: {
      ...document.content,
      layers: [
        {
          ...layer,
          objects: [
            {
              ...image,
              id: objectId,
              image_path: `/tmp/${objectId}.png`,
            },
          ],
        },
      ],
    },
  };
}

function canvasDocumentWithoutObjects(documentId: string, name: string) {
  const document = canvasDocumentWithIdentity(documentId, name, "unused-image");
  const layer = document.content.layers[0];

  return {
    ...document,
    content: {
      ...document.content,
      layers: [{ ...layer, objects: [] }],
    },
  };
}

function createDeferred<T>() {
  let resolve: (value: T) => void = () => {};
  let reject: (reason?: unknown) => void = () => {};
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });

  return { promise, resolve, reject };
}

async function advanceAutosave() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
}

async function flushAsyncWork() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("CanvasPage", () => {
  beforeEach(() => {
    localStorage.removeItem("astro-canvas-dock-widths");
    queryClient.clear();
    listCanvasDocuments.mockReset();
    createCanvasDocument.mockReset();
    getCanvasDocument.mockReset();
    saveCanvasDocument.mockReset();
    saveCanvasExport.mockReset();
    cancelGenerationJob.mockReset();
    editImage.mockReset();
    getCanvasGenerationStatus.mockReset().mockResolvedValue(null);
    generationCompleteListeners.clear();
    getImageModel.mockReset();
    pickSourceImages.mockReset();
    importCanvasAsset.mockReset().mockImplementation(async (path: string) => ({ id: "asset-1", file_path: `/managed${path}` }));
    exportCanvasFrame.mockReset();
    readImageSize.mockReset();

    listCanvasDocuments.mockResolvedValue([
      {
        id: "canvas-1",
        project_id: "project-1",
        name: "Mood board",
        document_path: "/tmp/canvas-1.json",
        preview_path: null,
        width: 1024,
        height: 1024,
        created_at: "2026-05-12T00:00:00Z",
        updated_at: "2026-05-12T00:00:00Z",
        deleted_at: null,
      },
    ]);
    getCanvasDocument.mockResolvedValue({
      id: "canvas-1",
      revision: 0,
      project_id: "project-1",
      name: "Mood board",
      document_path: "/tmp/canvas-1.json",
      preview_path: null,
      width: 1024,
      height: 1024,
      created_at: "2026-05-12T00:00:00Z",
      updated_at: "2026-05-12T00:00:00Z",
      deleted_at: null,
      content: {
        version: 1,
        viewport: { x: 0, y: 0, scale: 1 },
        frame: { x: 0, y: 0, width: 1024, height: 1024, aspect: "1:1" },
        layers: [
          {
            id: "layer-1",
            name: "Sketch",
            visible: true,
            locked: false,
            objects: [],
          },
        ],
      },
    });
    createCanvasDocument.mockResolvedValue({
      id: "canvas-2",
      project_id: "project-1",
      name: "Fresh canvas",
      document_path: "/tmp/canvas-2.json",
      preview_path: null,
      width: 1024,
      height: 1024,
      created_at: "2026-05-12T00:00:00Z",
      updated_at: "2026-05-12T00:00:00Z",
      deleted_at: null,
    });
    saveCanvasDocument.mockResolvedValue({
      id: "canvas-1",
      revision: 0,
      project_id: "project-1",
      name: "Mood board",
      document_path: "/tmp/canvas-1.json",
      preview_path: "/tmp/canvas-preview.png",
      width: 1024,
      height: 1024,
      created_at: "2026-05-12T00:00:00Z",
      updated_at: "2026-05-12T00:00:01Z",
      deleted_at: null,
    });
    saveCanvasExport.mockResolvedValue("/tmp/canvas-export.png");
    editImage.mockResolvedValue({
      generation_id: "generation-1",
      conversation_id: "conversation-1",
      images: [],
    });
    getImageModel.mockResolvedValue("gpt-image-2");
    pickSourceImages.mockResolvedValue([]);
    exportCanvasFrame.mockResolvedValue("data:image/png;base64,canvas-preview");
    readImageSize.mockResolvedValue({ width: 512, height: 512 });
  });

  afterEach(async () => {
    cleanup();
    vi.useRealTimers();
    // A failed write deliberately survives unmount for load/retry recovery.
    // Finish that write before the next test starts a fresh mocked app session.
    exportCanvasFrame.mockResolvedValue("preview");
    saveCanvasDocument.mockResolvedValue({ id: "canvas-1", revision: 1 });
    await waitForCanvasSaves("canvas-1", true, () => true);
    await waitForCanvasSaves("canvas-2", true, () => true);
    vi.restoreAllMocks();
  });

  it("places connected images and publishes only the chosen world-space frame to its workflow", async () => {
    const frame = { x: -150, y: 200, width: 480, height: 270, aspect: "16:9" };
    readFrameDocument.mockReturnValue({documentId: "canvas-1", fixedFrame: frame});
    savePromoImage.mockResolvedValue({id: "asset", path: "/managed/frame.png"});
    publishNodeFrame.mockClear();
    render(<MemoryRouter initialEntries={["/generate", "/canvas?nodeId=n&nodeScope=s&document=canvas-1&project=project-1"]}>
      <Routes><Route path="/canvas" element={<CanvasPage/>}/><Route path="/generate" element={<span>Node graph</span>}/></Routes>
    </MemoryRouter>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"canvasNode.restore"}));
    fireEvent.click(screen.getByRole("button", {name:"canvasNode.placeInputs"}));
    await waitFor(() => expect(saveCanvasDocument).toHaveBeenCalledWith("canvas-1", expect.objectContaining({
      frame, layers: [expect.objectContaining({objects: [
        expect.objectContaining({image_path:"/ref1.png"}), expect.objectContaining({image_path:"/ref2.png"}),
      ]})],
    }), expect.anything(), expect.anything()));
    expect(publishNodeFrame).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", {name:"canvasNode.update"}));
    await waitFor(() => expect(publishNodeFrame).toHaveBeenCalledWith({scope:"s",nodeId:"n"}, "canvas", "canvas-1", "/managed/frame.png", frame));
    fireEvent.click(screen.getByRole("button", {name:"canvasNode.back"}));
    expect(await screen.findByText("Node graph")).toBeInTheDocument();
  });

  it("keeps the published frame when rendering an updated canvas fails", async () => {
    const fixedFrame = {x: 5, y: 7, width: 100, height: 80, aspect: "custom"};
    readFrameDocument.mockReturnValue({documentId: "canvas-1", fixedFrame});
    publishNodeFrame.mockClear();
    exportCanvasFrame.mockRejectedValue(new Error("Image failed to decode"));
    render(<MemoryRouter initialEntries={["/canvas?nodeId=n&nodeScope=s&project=project-1"]}>
      <CanvasPage/>
    </MemoryRouter>, {wrapper: TestWrapper});
    const publish = await screen.findByRole("button", {name: "canvasNode.update"});
    await waitFor(() => expect(publish).toBeEnabled());
    fireEvent.click(publish);
    expect(await screen.findByText("canvasNode.failed")).toBeInTheDocument();
    expect(publishNodeFrame).not.toHaveBeenCalled();
    expect(screen.getByRole("button", {name: "canvasNode.restore"})).toBeEnabled();
  });

  it("shows a saved preview for a newer poster format and keeps it read-only", async () => {
    const record = canvasDocumentWithImage();
    const preview = "/tmp/future-preview.png";
    listCanvasDocuments.mockResolvedValue([{ ...record, preview_path: preview }]);
    getCanvasDocument.mockResolvedValue({ ...record, preview_path: preview, content: {
      ...record.content, promo: { schemaVersion: 77, futureOnly: "keep this data" },
    } });
    render(<CanvasPage />, { wrapper: TestWrapper });
    expect(await screen.findByText("promoLayout.unsupported")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "promoLayout.workspace" })).toHaveAttribute("src", preview);
    expect(screen.queryByText("Canvas stage")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    expect(saveCanvasDocument).not.toHaveBeenCalled();
  });

  it("loads canvas documents for the active project", async () => {
    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByRole("button", { name: "Mood board" })).toBeInTheDocument();
    expect(listCanvasDocuments).toHaveBeenCalledWith("project-1");
    await waitFor(() => {
      expect(getCanvasDocument).toHaveBeenCalledWith("canvas-1");
    });
  });
  it.each(["toolbar", "shortcut"])("opens new text defaults instead of styling the old selection via %s", async (source) => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());
    render(<CanvasPage />, { wrapper: TestWrapper });
    fireEvent.click(await screen.findByRole("button", { name: "select image" }));
    expect(screen.getByText("Selected objects: image-1")).toBeInTheDocument();
    if (source === "toolbar") fireEvent.click(screen.getByRole("button", { name: "canvas.tool.text" }));
    else fireEvent.keyDown(window, { key: "t" });
    expect(screen.getByText("Selected objects: none")).toBeInTheDocument();
    expect(screen.getByLabelText("canvas.fontFamily")).toBeInTheDocument();
  });

  it("creates a new canvas document", async () => {
    render(<CanvasPage />, { wrapper: TestWrapper });

    fireEvent.click(await screen.findByRole("button", { name: "New Canvas" }));

    await waitFor(() => {
      expect(createCanvasDocument).toHaveBeenCalledWith("project-1", null);
    });
  });

  it("still lets the user create the first canvas when the list is empty", async () => {
    listCanvasDocuments.mockResolvedValueOnce([]);

    render(<CanvasPage />, { wrapper: TestWrapper });

    const emptyStateCard = await screen.findByTestId("canvas-empty-state-card");
    expect(emptyStateCard).toHaveClass("w-[min(360px,calc(100%-48px))]");

    fireEvent.click(within(emptyStateCard).getByRole("button", { name: "New Canvas" }));

    await waitFor(() => {
      expect(createCanvasDocument).toHaveBeenCalledWith("project-1", null);
    });
  });

  it("keeps the toolbar, inspector, export and generation in sync for a tall preset", async () => {
    getImageModel.mockResolvedValue("gemini-nano-banana-3");
    editImage.mockResolvedValueOnce({ generation_id: "g", conversation_id: "c", images: [] });
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: none");
    const aspect = screen.getByRole("combobox", { name: "generate.aspectRatioLabel" });
    fireEvent.change(aspect, { target: { value: "1:8" } });
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    expect(screen.getByRole("combobox", { name: "canvas.framePreset" })).toHaveValue("1:8");
    fireEvent.change(screen.getByPlaceholderText("Describe how to develop this framed sketch..."), { target: { value: "Panorama" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(editImage).toHaveBeenCalledWith(expect.objectContaining({
      model: "gemini-nano-banana-3", aspectRatio: "1:8",
    })));
    expect(exportCanvasFrame).toHaveBeenCalledWith(expect.objectContaining({
      frame: { x: 0, y: -3584, width: 1024, height: 8192, aspect: "1:8" },
    }));
  });

  it("keeps a large frame centered within export limits and lets the user return to free resize", async () => {
    const doc = canvasDocumentWithImage();
    doc.content.frame = { x: -100, y: 30, width: 2048, height: 1024, aspect: "free" };
    getCanvasDocument.mockResolvedValueOnce(doc);
    render(<CanvasPage />, { wrapper: TestWrapper });
    const aspect = await screen.findByRole("combobox", { name: "generate.aspectRatioLabel" });
    fireEvent.change(aspect, { target: { value: "1:8" } });
    expect(aspect).toHaveValue("1:8");
    fireEvent.change(aspect, { target: { value: "custom" } });
    expect(aspect).toHaveValue("custom");
    await waitFor(() => expect(saveCanvasDocument).toHaveBeenCalledWith("canvas-1", expect.objectContaining({
      frame: { x: 412, y: -3554, width: 1024, height: 8192, aspect: "free" },
    }), expect.anything(), expect.anything()));
  });

  it("submits generation with an exported frame path", async () => {
    let resolveEditImage: (value: unknown) => void = () => {};
    editImage.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveEditImage = resolve;
      }),
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    await screen.findByRole("button", { name: "Mood board" });
    await screen.findByText("Canvas objects: none");

    fireEvent.click(screen.getByRole("button", { name: "Mood board" }));
    fireEvent.change(
      screen.getByPlaceholderText(
        "Describe how to develop this framed sketch...",
      ),
      {
        target: {
          value: "Turn this sketch into a polished cinematic environment",
        },
      },
    );
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    expect(
      await screen.findByRole("status", { name: "Generating..." }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Generating..." }),
    ).toBeDisabled();

    await waitFor(() => {
      expect(saveCanvasExport).toHaveBeenCalledWith(
        "canvas-1",
        expect.any(String),
      );
    });

    await waitFor(() => {
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "gpt-image-2",
          prompt: "Turn this sketch into a polished cinematic environment",
          sourceImagePaths: ["/tmp/canvas-export.png"],
          projectId: "project-1",
        }),
      );
    });
    const persisted = saveCanvasDocument.mock.calls.at(-1)?.[1].generation_requests.at(-1);
    expect(persisted.parameters).toEqual({
      model: "gpt-image-2",
      prompt: "Turn this sketch into a polished cinematic environment",
    });

    resolveEditImage({
      generation_id: "generation-1",
      conversation_id: "conversation-1",
      images: [],
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled();
    });
  });

  it("persists a pending request before submission and inserts returned images as one undo batch", async () => {
    editImage.mockResolvedValueOnce({
      generation_id: "g",
      conversation_id: "c",
      images: [
        {
          id: "a",
          generation_id: "g",
          file_path: "/a.png",
          thumbnail_path: "/a.png",
          width: 200,
          height: 100,
          file_size: 1,
        },
        {
          id: "b",
          generation_id: "g",
          file_path: "/b.png",
          thumbnail_path: "/b.png",
          width: 100,
          height: 100,
          file_size: 1,
        },
      ],
    });
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: none");
    fireEvent.change(
      screen.getByPlaceholderText(
        "Describe how to develop this framed sketch...",
      ),
      { target: { value: "draw" } },
    );
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(saveCanvasDocument).toHaveBeenCalledWith(
        "canvas-1",
        expect.objectContaining({
          generation_requests: [
            expect.objectContaining({
              status: "completed",
              image_ids: ["a", "b"],
            }),
          ],
        }),
        expect.any(String),
        expect.any(Number),
      ),
    );
    expect(saveCanvasDocument.mock.invocationCallOrder[0]).toBeLessThan(
      editImage.mock.invocationCallOrder[0],
    );
    const requestId = editImage.mock.calls[0][0].clientRequestId;
    await screen.findByText(
      `Canvas objects: canvas-result:${requestId}:a,canvas-result:${requestId}:b`,
    );
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    await screen.findByText("Canvas objects: none");
    fireEvent.keyDown(window, { key: "x" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(screen.getByText("Canvas objects: none")).toBeInTheDocument();
  });

  it("shows failed exports and retries with a new request identity", async () => {
    saveCanvasExport.mockRejectedValueOnce(new Error("PNG write failed"));
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: none");
    fireEvent.change(screen.getByLabelText("Generation prompt"), {
      target: { value: "draw" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByText(/PNG write failed/)).toBeInTheDocument();
    expect(editImage).not.toHaveBeenCalled();
    const firstId =
      saveCanvasDocument.mock.calls[0][1].generation_requests[0].request_id;
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(
      screen.getByRole("button", { name: "canvas.generationRetry" }),
    );
    await waitFor(() => expect(editImage).toHaveBeenCalled());
    expect(editImage.mock.calls[0][0].clientRequestId).not.toBe(firstId);
  });

  it("requires confirmation before resubmitting a reopened request with unknown provider outcome", async () => {
    const document = canvasDocumentWithImage();
    document.content.generation_requests = [{
      request_id: "unconfirmed", project_id: "project-1", prompt: "original edit",
      frame: { ...document.content.frame }, status: "failed", image_ids: [], created_at: "",
      error: "Provider unavailable", source_image_path: "/tmp/original-export.png",
    }];
    getCanvasDocument.mockResolvedValueOnce(document);
    getCanvasGenerationStatus.mockResolvedValue({
      generation_id: "original", status: "interrupted", error: "Unconfirmed", error_code: "provider_outcome_unknown", images: [],
    });
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    await waitFor(() => expect(saveCanvasDocument).toHaveBeenCalledWith("canvas-1",
      expect.objectContaining({ generation_requests: [expect.objectContaining({error_code: "provider_outcome_unknown"})] }),
      expect.anything(), expect.any(Number)));
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    const retry = screen.getByRole("button", { name: "canvas.generationRetry" });
    fireEvent.click(retry);
    await screen.findByRole("dialog", { name: "generate.unknownRetryTitle" });
    expect(editImage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "favorites.cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(editImage).not.toHaveBeenCalled();
    fireEvent.click(retry);
    fireEvent.click(await screen.findByRole("button", { name: "generate.confirmUnknownRetry" }));
    await waitFor(() => expect(editImage).toHaveBeenCalledTimes(1));
    expect(editImage.mock.calls[0][0].clientRequestId).not.toBe("unconfirmed");
  });

  it("uses a recovered canvas result when its saved failure is stale at retry time", async () => {
    const document = canvasDocumentWithImage();
    document.content.generation_requests = [{
      request_id: "saved-failure", project_id: "project-1", generation_id: "saved-generation",
      prompt: "Recovered edit", frame: { ...document.content.frame }, status: "failed",
      image_ids: [], created_at: "", error: "Could not save image",
      error_code: "local_processing_failed", source_image_path: "/tmp/original-export.png",
    }];
    getCanvasDocument.mockResolvedValueOnce(document);
    getCanvasGenerationStatus.mockResolvedValue({
      generation_id: "saved-generation", status: "failed", error: "Could not save image",
      error_code: "local_processing_failed", images: [],
    });
    render(<CanvasPage />, { wrapper: TestWrapper });
    await waitFor(() => expect(getCanvasGenerationStatus).toHaveBeenCalledWith("canvas-1", "saved-failure"));
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    getCanvasGenerationStatus.mockResolvedValue({
      generation_id: "saved-generation", status: "completed", error: null, error_code: null,
      images: [{ id: "recovered", file_path: "/tmp/recovered.png", width: 100, height: 100 }],
    });
    fireEvent.click(screen.getByRole("button", { name: "canvas.generationRetry" }));
    await screen.findByText(/canvas-result:saved-failure:recovered/);
    expect(editImage).not.toHaveBeenCalled();
  });

  it("retries a saved request using its original export instead of the changed canvas", async () => {
    const document = canvasDocumentWithImage();
    document.content.generation_requests = [
      {
        request_id: "old-request",
        project_id: "project-1",
        prompt: "original edit",
        frame: { ...document.content.frame },
        status: "failed",
        image_ids: [],
        created_at: "",
        error: "failed",
        source_image_path: "/tmp/original-export.png",
        parameters: {
          prompt: "original edit",
          model: "gpt-image-2.6-flare",
          advancedOptions: { markupPath: "/tmp/original-markup.png" },
        },
      },
    ];
    getCanvasDocument.mockResolvedValueOnce(document);
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(
      screen.getByRole("button", { name: "canvas.generationRetry" }),
    );
    await waitFor(() =>
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceImagePaths: ["/tmp/original-export.png"],
          advancedOptions: { markupPath: "/tmp/original-markup.png" },
        }),
      ),
    );
    expect(saveCanvasExport).not.toHaveBeenCalled();
  });

  it.each(["jpeg", "png"] as const)("retries a saved Nano Banana canvas edit with compatible parameters (%s)", async (format) => {
    const document = canvasDocumentWithImage();
    const parameters = {
      model: "gemini-nano-banana-2.1", prompt: "Wide variations", imageCount: 1,
      aspectRatio: "16:9", resolution: "2K", quality: "auto",
    } as const;
    document.content.generation_requests = [{
      request_id: "banana-edit", project_id: "project-1", prompt: parameters.prompt,
      frame: document.content.frame, status: "failed", error: "Provider unavailable", image_ids: [], created_at: "",
      source_image_path: "/tmp/original-export.png", parameters: { ...parameters, outputFormat: format },
    }];
    getCanvasDocument.mockResolvedValueOnce(document);
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "canvas.generationRetry" }));
    await waitFor(() => expect(editImage).toHaveBeenCalledWith(expect.objectContaining({
      ...parameters, sourceImagePaths: ["/tmp/original-export.png"],
    })));
    expect(editImage.mock.calls[0][0].outputFormat).toBe(format);
  });

  it("retries historical canvas placeholders with the saved model's defaults", async () => {
    const document = canvasDocumentWithImage();
    document.content.generation_requests = [{
      request_id: "old-banana", project_id: "project-1", prompt: "Retry sketch",
      frame: document.content.frame, status: "failed", error: "Provider unavailable", image_ids: [], created_at: "",
      source_image_path: "/tmp/original-export.png",
      parameters: { model: "gemini-nano-banana-2.1", prompt: "", size: "auto", quality: "auto", outputFormat: "png" },
    }];
    getCanvasDocument.mockResolvedValueOnce(document);
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "canvas.generationRetry" }));
    await waitFor(() => expect(editImage).toHaveBeenCalledTimes(1));
    expect(editImage.mock.calls[0][0]).toMatchObject({ model: "gemini-nano-banana-2.1" });
    for (const field of ["quality", "size", "outputFormat"]) {
      expect(editImage.mock.calls[0][0]).not.toHaveProperty(field);
    }
  });

  it("merges late results into current edits and keeps completion metadata through undo", async () => {
    const deferred = createDeferred<unknown>();
    editImage.mockReturnValueOnce(deferred.promise);
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    fireEvent.change(screen.getByLabelText("Generation prompt"), {
      target: { value: "draw" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(editImage).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await act(async () =>
      deferred.resolve({
        generation_id: "g",
        conversation_id: "c",
        images: [{ id: "a", file_path: "/a.png", width: 100, height: 100 }],
      }),
    );
    await waitFor(() =>
      expect(
        saveCanvasDocument.mock.calls.at(-1)?.[1].layers[1].objects[0].x,
      ).toBe(112),
    );
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    await screen.findByText("Canvas objects: image-1");
    vi.useFakeTimers();
    await advanceAutosave();
    expect(
      saveCanvasDocument.mock.calls.at(-1)?.[1].generation_requests[0].status,
    ).toBe("completed");
  });

  it("does not place a late result into another document", async () => {
    const first = canvasDocumentWithIdentity(
        "canvas-1",
        "Mood board",
        "image-a",
      ),
      second = canvasDocumentWithIdentity(
        "canvas-2",
        "Second canvas",
        "image-b",
      );
    listCanvasDocuments.mockResolvedValue([first, second]);
    getCanvasDocument.mockImplementation((id: string) =>
      Promise.resolve(id === "canvas-1" ? first : second),
    );
    const deferred = createDeferred<unknown>();
    editImage.mockReturnValueOnce(deferred.promise);
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-a");
    fireEvent.change(screen.getByLabelText("Generation prompt"), {
      target: { value: "draw" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(editImage).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    await screen.findByText("Canvas objects: image-b");
    await act(async () =>
      deferred.resolve({
        generation_id: "g",
        conversation_id: "c",
        images: [{ id: "a", file_path: "/a.png", width: 100, height: 100 }],
      }),
    );
    expect(screen.getByText("Canvas objects: image-b")).toBeInTheDocument();
    expect(
      saveCanvasDocument.mock.calls.filter((call) => call[0] === "canvas-2"),
    ).toHaveLength(0);
  });

  it("gives the canvas prompt editor a larger writing area", async () => {
    render(<CanvasPage />, { wrapper: TestWrapper });

    const promptEditor = await screen.findByPlaceholderText(
      "Describe how to develop this framed sketch...",
    );

    expect(promptEditor).toHaveClass("min-h-[144px]");
  });

  it("starts with properties and preserves the generation draft while switching inspector tabs", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas stage");
    const properties = screen.getByRole("tab", {
      name: "canvas.properties",
    });
    expect(properties).toHaveAttribute("aria-selected", "true");
    const generation = screen.getByRole("tab", { name: "Generation" });
    fireEvent.click(generation);
    const editor = screen.getByPlaceholderText(
      "Describe how to develop this framed sketch...",
    );
    fireEvent.change(editor, { target: { value: "A quiet mountain lake" } });
    fireEvent.click(screen.getByRole("tab", { name: "Layers" }));
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    expect(screen.getByRole("tab", { name: "Layers" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    fireEvent.click(generation);
    expect(
      screen.getByPlaceholderText(
        "Describe how to develop this framed sketch...",
      ),
    ).toBe(editor);
    expect(editor).toHaveValue("A quiet mountain lake");
  });

  it("reserves space for documents when opened beside the inspector at 1200px", async () => {
    const original = window.matchMedia;
    const mediaSpy = vi
      .spyOn(window, "matchMedia")
      .mockImplementation((query) => ({
        ...original(query),
        matches: query === "(min-width: 1200px)",
      }));
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas stage");
    expect(document.getElementById("canvas-inspector")).toHaveAttribute(
      "data-layout",
      "docked",
    );
    expect(document.getElementById("canvas-documents")).toHaveAttribute(
      "data-layout",
      "docked",
    );
    const resize = screen.getByRole("separator", { name: "studio.canvas.inspector" });
    fireEvent.keyDown(resize, { key: "ArrowLeft" });
    expect(resize).toHaveAttribute("aria-valuenow", "316");
    expect(screen.getByLabelText("Canvas workspace")).toHaveStyle({ gridTemplateColumns: "minmax(0, 1fr) 316px" });
    fireEvent.keyDown(resize, { key: "Home" });
    expect(resize).toHaveAttribute("aria-valuenow", "264");
    expect(JSON.parse(localStorage.getItem("astro-canvas-dock-widths")!)).toEqual([220, 264]);
    fireEvent.click(
      screen.getByRole("button", { name: "studio.canvas.documents" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Canvas workspace")).toHaveStyle({ gridTemplateColumns: "220px minmax(0, 1fr) 264px" });
    fireEvent.click(screen.getByRole("button", { name: "canvas.compactInspector" }));
    expect(screen.getByLabelText("Canvas workspace")).toHaveStyle({ gridTemplateColumns: "220px minmax(0, 1fr) 190px" });
    fireEvent.click(screen.getByRole("button", { name: "Brush" }));
    const properties = document.getElementById("canvas-panel-properties")!;
    const slider = within(properties).getByRole("slider");
    fireEvent.change(slider, { target: { value: "14" } });
    expect(properties).toHaveTextContent("14 px");
    const color = properties.querySelector('input[type="color"]')!;
    fireEvent.change(color, { target: { value: "#ff7700" } });
    expect(color).toHaveValue("#ff7700");
    mediaSpy.mockRestore();
  });

  it("uses the professional editor layout with floating canvas tools", async () => {
    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByLabelText("Canvas workspace")).toHaveStyle({ gridTemplateColumns: "minmax(0, 1fr)" });
    await screen.findByText("Canvas stage");
    expect(screen.getByText("1 canvas")).toBeInTheDocument();
    expect(screen.getByText("0 objects")).toBeInTheDocument();
    expect(screen.getByLabelText("Generation and layers")).toBeInTheDocument();
    expect(screen.getByTestId("canvas-floating-toolbar")).toBeInTheDocument();
  });

  it("opens one compact panel at a time and restores focus on Escape", async () => {
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas stage");
    const documents = screen.getByRole("button", {
      name: "studio.canvas.documents",
    });
    const inspector = screen.getByRole("button", {
      name: "studio.canvas.inspector",
    });
    expect(documents).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(documents);
    expect(documents).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(inspector);
    expect(documents).toHaveAttribute("aria-expanded", "false");
    expect(inspector).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(inspector).toHaveAttribute("aria-expanded", "false");
    expect(inspector).toHaveFocus();
    expect(screen.getByText("Canvas stage")).toBeInTheDocument();
  });

  it("focuses the compact inspector and suspends canvas shortcuts until it closes", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("1 object");
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    const inspector = screen.getByRole("button", {
      name: "studio.canvas.inspector",
    });
    inspector.focus();
    fireEvent.click(inspector);
    const panel = document.getElementById("canvas-inspector")!;
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(window, { key: "Delete" });
    fireEvent.keyDown(window, { key: "b" });
    expect(screen.getByText("1 object")).toBeInTheDocument();
    expect(screen.getByText("Active tool: select")).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(inspector).toHaveFocus();
    expect(inspector).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(window, { key: "b" });
    expect(screen.getByText("Active tool: brush")).toBeInTheDocument();
  });

  it("releases the compact panel when resizing to the docked layout", async () => {
    const originalMatchMedia = window.matchMedia;
    let docked = false;
    let onResize = () => {};
    const mediaSpy = vi
      .spyOn(window, "matchMedia")
      .mockImplementation((query) =>
        query === "(min-width: 1200px)"
          ? {
              ...originalMatchMedia(query),
              get matches() {
                return docked;
              },
              addEventListener: (_event, listener) => {
                onResize = listener as () => void;
              },
            }
          : originalMatchMedia(query),
      );
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas stage");
    fireEvent.click(
      screen.getByRole("button", { name: "studio.canvas.inspector" }),
    );
    expect(
      screen.getByRole("dialog", { name: "Generation and layers" }),
    ).toHaveAttribute("aria-modal", "true");
    act(() => {
      docked = true;
      onResize();
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "b" });
    expect(screen.getByText("Active tool: brush")).toBeInTheDocument();
    mediaSpy.mockRestore();
  });

  it("localizes the default name when adding a new layer", async () => {
    render(<CanvasPage />, { wrapper: TestWrapper });

    await screen.findByText("0 objects");
    fireEvent.click(screen.getByRole("tab", { name: "Layers" }));
    fireEvent.click(screen.getByRole("button", { name: "New Layer" }));

    expect(screen.getByText("Canvas Layer 2")).toBeInTheDocument();
  });

  it("imports an image into the canvas document", async () => {
    pickSourceImages.mockResolvedValue(["/tmp/reference.png"]);

    render(<CanvasPage />, { wrapper: TestWrapper });

    fireEvent.click(
      await screen.findByRole("button", { name: "Import Image" }),
    );

    await waitFor(() => {
      expect(pickSourceImages).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(saveCanvasDocument).toHaveBeenCalledWith(
        "canvas-1",
        expect.objectContaining({
          layers: [
            expect.objectContaining({
              objects: [
                expect.objectContaining({
                  type: "image",
                  image_path: "/managed/tmp/reference.png",
                  asset_id: "asset-1",
                  original_width: 512,
                  original_height: 512,
                }),
              ],
            }),
          ],
        }),
        expect.any(String),
        expect.any(Number),
      );
    });

    expect(screen.getByText("Active tool: select")).toBeInTheDocument();
  });

  it("deletes the selected image with the Delete shortcut and autosaves", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByText("1 object")).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    expect(screen.getByText("Selected objects: image-1")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Delete", code: "Delete" });
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalledWith(
      "canvas-1",
      expect.objectContaining({
        layers: [expect.objectContaining({ objects: [] })],
      }),
      expect.any(String),
        expect.any(Number),
    );
  });

  it("supports tool shortcuts but ignores them while typing in the prompt", async () => {
    render(<CanvasPage />, { wrapper: TestWrapper });

    await screen.findByText("0 objects");
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByText("Active tool: select")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "b", code: "KeyB" });
    expect(screen.getByText("Active tool: brush")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    const promptEditor = screen.getByLabelText("Generation prompt");
    promptEditor.focus();
    fireEvent.keyDown(promptEditor, { key: "b", code: "KeyB" });

    expect(screen.getByText("Active tool: select")).toBeInTheDocument();
  });

  it("copies and pastes the selected image and autosaves both objects", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByText("1 object")).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));

    fireEvent.keyDown(window, { key: "c", metaKey: true });
    fireEvent.keyDown(window, { key: "v", metaKey: true });
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalled();
    const savedContent = saveCanvasDocument.mock.calls.at(-1)?.[1];
    expect(savedContent.layers[0].objects).toHaveLength(2);
    expect(savedContent.layers[0].objects[0].id).toBe("image-1");
    expect(savedContent.layers[0].objects[1]).toMatchObject({
      type: "image",
      image_path: "/tmp/image-1.png",
    });
    expect(savedContent.layers[0].objects[1].id).not.toBe("image-1");
  });

  it("moves the selected image by the stage delta and autosaves", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByText("1 object")).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalled();
    const savedContent = saveCanvasDocument.mock.calls.at(-1)?.[1];
    expect(savedContent.layers[0].objects[0]).toMatchObject({ x: 112, y: 58 });
  });

  it("fits the selected image to the reported stage size", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByText("1 object")).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    expect(screen.getByText("1 selected")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "resize stage" }));
    fireEvent.click(screen.getByRole("button", { name: "canvas.zoomOptions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fit Selection" }));

    expect(screen.getByText("400%")).toBeInTheDocument();
    await advanceAutosave();
    expect(saveCanvasDocument).toHaveBeenCalledWith(
      "canvas-1",
      expect.objectContaining({
        viewport: { x: -200, y: -100, scale: 4 },
      }),
      expect.any(String),
        expect.any(Number),
    );
  });

  it("brings the selected image to the front and autosaves the object order", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithTwoImages());

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByText("2 objects")).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "canvas.actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Bring to Front" }));
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalled();
    const savedContent = saveCanvasDocument.mock.calls.at(-1)?.[1];
    expect(
      savedContent.layers[0].objects.map((object: { id: string }) => object.id),
    ).toEqual(["image-2", "image-1"]);
  });

  it("clears selection immediately when switching canvas documents", async () => {
    const firstDocument = canvasDocumentWithImage();
    const secondDocument = {
      ...canvasDocumentWithImage(),
      id: "canvas-2",
      name: "Second canvas",
      document_path: "/tmp/canvas-2.json",
    };
    let resolveSecondDocument: (
      document: typeof secondDocument,
    ) => void = () => {};

    listCanvasDocuments.mockResolvedValueOnce([firstDocument, secondDocument]);
    getCanvasDocument.mockResolvedValueOnce(firstDocument);
    getCanvasDocument.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSecondDocument = resolve;
        }),
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByText("1 object")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    expect(
      await screen.findByText("Selected objects: image-1"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));

    expect(await screen.findByText("Loading canvas...")).toBeInTheDocument();
    expect(screen.queryByText("Canvas stage")).not.toBeInTheDocument();

    await act(async () => {
      resolveSecondDocument(secondDocument);
    });

    expect(
      await screen.findByText("Selected objects: none"),
    ).toBeInTheDocument();
  });

  it("ignores stale document loads that resolve after the selected document", async () => {
    const firstDocument = canvasDocumentWithIdentity(
      "canvas-1",
      "Mood board",
      "image-a",
    );
    const secondDocument = canvasDocumentWithIdentity(
      "canvas-2",
      "Second canvas",
      "image-1",
    );
    const firstLoad = createDeferred<typeof firstDocument>();
    const secondLoad = createDeferred<typeof secondDocument>();

    listCanvasDocuments.mockResolvedValue([firstDocument, secondDocument]);
    getCanvasDocument.mockImplementation((documentId: string) =>
      documentId === firstDocument.id ? firstLoad.promise : secondLoad.promise,
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getCanvasDocument).toHaveBeenCalledWith("canvas-1");
    });
    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    await waitFor(() => {
      expect(getCanvasDocument).toHaveBeenCalledWith("canvas-2");
    });

    await act(async () => {
      secondLoad.resolve(secondDocument);
      await secondLoad.promise;
    });
    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    expect(screen.getByText("Selected objects: image-1")).toBeInTheDocument();

    await act(async () => {
      firstLoad.resolve(firstDocument);
      await firstLoad.promise;
    });

    expect(screen.getByText("Canvas objects: image-1")).toBeInTheDocument();
    expect(screen.getByText("Selected objects: image-1")).toBeInTheDocument();
    expect(
      screen.queryByText("Canvas objects: image-a"),
    ).not.toBeInTheDocument();
  });

  it("blocks edits and autosave until the selected document finishes loading", async () => {
    const firstDocument = canvasDocumentWithImage();
    const secondDocument = canvasDocumentWithoutObjects(
      "canvas-2",
      "Second canvas",
    );
    const secondLoad = createDeferred<typeof secondDocument>();

    listCanvasDocuments.mockResolvedValue([firstDocument, secondDocument]);
    getCanvasDocument.mockImplementation((documentId: string) =>
      documentId === firstDocument.id
        ? Promise.resolve(firstDocument)
        : secondLoad.promise,
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.keyDown(window, { key: "c", metaKey: true });
    vi.useFakeTimers();
    saveCanvasDocument.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    await flushAsyncWork();
    expect(getCanvasDocument).toHaveBeenCalledWith("canvas-2");
    fireEvent.keyDown(window, { key: "v", code: "KeyV", ctrlKey: true });
    await advanceAutosave();

    expect(saveCanvasDocument).not.toHaveBeenCalled();

    await act(async () => {
      secondLoad.resolve(secondDocument);
      await secondLoad.promise;
    });
    expect(screen.getByText("Canvas objects: none")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "v", code: "KeyV", ctrlKey: true });
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalledWith(
      "canvas-2",
      expect.objectContaining({
        layers: [
          expect.objectContaining({
            objects: [
              expect.objectContaining({ image_path: "/tmp/image-1.png" }),
            ],
          }),
        ],
      }),
      expect.any(String),
        expect.any(Number),
    );
  });

  it("ignores tool shortcuts until the selected document finishes loading", async () => {
    const firstDocument = canvasDocumentWithImage();
    const secondDocument = canvasDocumentWithoutObjects(
      "canvas-2",
      "Second canvas",
    );
    const secondLoad = createDeferred<typeof secondDocument>();

    listCanvasDocuments.mockResolvedValue([firstDocument, secondDocument]);
    getCanvasDocument.mockImplementation((documentId: string) =>
      documentId === firstDocument.id
        ? Promise.resolve(firstDocument)
        : secondLoad.promise,
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(screen.getByText("Active tool: select")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    expect(await screen.findByText("Loading canvas...")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "b", code: "KeyB" });

    await act(async () => {
      secondLoad.resolve(secondDocument);
      await secondLoad.promise;
    });

    expect(await screen.findByText("Active tool: select")).toBeInTheDocument();
  });

  it("queues the latest dirty snapshot on unmount before maintenance can finish", async () => {
    const preview = createDeferred<string>();
    getCanvasDocument.mockResolvedValue(canvasDocumentWithImage());
    exportCanvasFrame.mockReturnValueOnce(preview.promise);
    const { unmount } = render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    expect(screen.getByText("Unsaved")).toBeInTheDocument();
    unmount();
    let flushed = false;
    const flush = flushCanvasSaves().then(() => {
      flushed = true;
    });
    await flushAsyncWork();
    expect(flushed).toBe(false);
    expect(saveCanvasDocument).not.toHaveBeenCalled();
    preview.resolve("latest-preview");
    await act(async () => {
      await flush;
    });
    expect(saveCanvasDocument).toHaveBeenCalledWith(
      "canvas-1",
      expect.objectContaining({
        layers: [
          expect.objectContaining({
            objects: [expect.objectContaining({ x: 112, y: 58 })],
          }),
        ],
      }),
      "latest-preview",
        expect.any(Number),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(saveCanvasDocument).toHaveBeenCalledTimes(1);
  });

  it("does not queue a redundant save when a clean canvas unmounts", async () => {
    const { unmount } = render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: none");
    unmount();
    await flushCanvasSaves();
    expect(saveCanvasDocument).not.toHaveBeenCalled();
  });

  it("serializes same-document saves so the newest snapshot is written last", async () => {
    const document = canvasDocumentWithImage();
    const firstSave = createDeferred<typeof document>();
    const secondSave = createDeferred<typeof document>();

    getCanvasDocument.mockResolvedValue(document);
    saveCanvasDocument
      .mockImplementationOnce(() => firstSave.promise)
      .mockImplementationOnce(() => secondSave.promise);

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalledTimes(1);

    expect(saveCanvasDocument.mock.calls[0][3]).toBe(0);
    firstSave.resolve({ ...document, revision: 1 });
    await flushAsyncWork();

    expect(saveCanvasDocument).toHaveBeenCalledTimes(2);
    expect(saveCanvasDocument.mock.calls[1][3]).toBe(1);
    expect(saveCanvasDocument.mock.calls[1][0]).toBe("canvas-1");
    expect(
      saveCanvasDocument.mock.calls[1][1].layers[0].objects[0],
    ).toMatchObject({
      x: 124,
      y: 66,
    });

    secondSave.resolve(document);
    await flushAsyncWork();

    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("flushes a dirty document before query reconciliation selects another", async () => {
    const firstDocument = canvasDocumentWithImage();
    const secondDocument = canvasDocumentWithoutObjects(
      "canvas-2",
      "Second canvas",
    );

    listCanvasDocuments.mockResolvedValue([firstDocument, secondDocument]);
    getCanvasDocument.mockImplementation((documentId: string) =>
      Promise.resolve(
        documentId === firstDocument.id ? firstDocument : secondDocument,
      ),
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    saveCanvasDocument.mockClear();

    listCanvasDocuments.mockResolvedValue([secondDocument]);
    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: ["canvas-documents", "project-1"],
      });
      await vi.advanceTimersByTimeAsync(0);
    });
    await flushAsyncWork();

    expect(saveCanvasDocument).toHaveBeenCalledWith(
      "canvas-1",
      expect.objectContaining({
        layers: [
          expect.objectContaining({
            objects: [expect.objectContaining({ x: 112, y: 58 })],
          }),
        ],
      }),
      expect.any(String),
        expect.any(Number),
    );

    const secondLoadIndex = getCanvasDocument.mock.calls.findIndex(
      ([documentId]) => documentId === "canvas-2",
    );
    expect(secondLoadIndex).toBeGreaterThanOrEqual(0);
    expect(saveCanvasDocument.mock.invocationCallOrder[0]).toBeLessThan(
      getCanvasDocument.mock.invocationCallOrder[secondLoadIndex],
    );
  });

  it("keeps a failed autosave dirty and retries the same snapshot", async () => {
    const document = canvasDocumentWithImage();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    getCanvasDocument.mockResolvedValue(document);
    saveCanvasDocument.mockRejectedValueOnce(
      new Error("secret backend credential must not be rendered"),
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();
    await flushAsyncWork();

    expect(screen.getByRole("alert")).toHaveTextContent("Save failed");
    expect(
      screen.getByRole("button", { name: "Retry save" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/secret backend credential/i),
    ).not.toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();

    const failedSnapshot = saveCanvasDocument.mock.calls[0][1];
    fireEvent.click(screen.getByRole("button", { name: "Retry save" }));
    await flushAsyncWork();

    expect(saveCanvasDocument).toHaveBeenCalledTimes(2);
    expect(saveCanvasDocument.mock.calls[1][0]).toBe("canvas-1");
    expect(saveCanvasDocument.mock.calls[1][1]).toEqual(failedSnapshot);
    expect(
      saveCanvasDocument.mock.calls[1][1].layers[0].objects[0],
    ).toMatchObject({
      x: 112,
      y: 58,
    });
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("keeps the old document editable when a switch flush fails", async () => {
    const firstDocument = canvasDocumentWithImage();
    const secondDocument = canvasDocumentWithoutObjects(
      "canvas-2",
      "Second canvas",
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    listCanvasDocuments.mockResolvedValue([firstDocument, secondDocument]);
    getCanvasDocument.mockImplementation((documentId: string) =>
      Promise.resolve(
        documentId === firstDocument.id ? firstDocument : secondDocument,
      ),
    );
    saveCanvasDocument.mockRejectedValueOnce(
      new Error("private switch flush failure"),
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));

    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    await flushAsyncWork();

    expect(screen.getByRole("alert")).toHaveTextContent("Save failed");
    expect(
      screen.getByRole("button", { name: "Retry save" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Canvas objects: image-1")).toBeInTheDocument();
    expect(getCanvasDocument).not.toHaveBeenCalledWith("canvas-2");
    expect(saveCanvasDocument).toHaveBeenCalledWith(
      "canvas-1",
      expect.objectContaining({
        layers: [
          expect.objectContaining({
            objects: [expect.objectContaining({ x: 112, y: 58 })],
          }),
        ],
      }),
      expect.any(String),
        expect.any(Number),
    );
    expect(
      saveCanvasDocument.mock.calls.every(
        ([documentId]) => documentId === "canvas-1",
      ),
    ).toBe(true);
    expect(
      screen.queryByText(/private switch flush failure/i),
    ).not.toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry save" }));
    await flushAsyncWork();
    expect(screen.getByText("Saved")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    await flushAsyncWork();

    expect(getCanvasDocument).toHaveBeenCalledWith("canvas-2");
    expect(screen.getByText("Canvas objects: none")).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("does not continue a queued document transition after a flush fails", async () => {
    const firstDocument = canvasDocumentWithImage();
    const secondDocument = canvasDocumentWithoutObjects(
      "canvas-2",
      "Second canvas",
    );
    const thirdDocument = canvasDocumentWithoutObjects(
      "canvas-3",
      "Third canvas",
    );
    const failedFlush = createDeferred<typeof firstDocument>();

    listCanvasDocuments.mockResolvedValue([
      firstDocument,
      secondDocument,
      thirdDocument,
    ]);
    getCanvasDocument.mockImplementation((documentId: string) =>
      Promise.resolve(
        documentId === firstDocument.id
          ? firstDocument
          : documentId === secondDocument.id
            ? secondDocument
            : thirdDocument,
      ),
    );
    saveCanvasDocument.mockImplementationOnce(() => failedFlush.promise);

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));

    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    fireEvent.click(screen.getByRole("button", { name: "Third canvas" }));
    await act(async () => {
      failedFlush.reject(new Error("switch flush failed"));
      await failedFlush.promise.catch(() => {});
    });
    await flushAsyncWork();

    expect(saveCanvasDocument).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Save failed");
    expect(screen.getByText("Canvas objects: image-1")).toBeInTheDocument();
    expect(getCanvasDocument).not.toHaveBeenCalledWith("canvas-2");
    expect(getCanvasDocument).not.toHaveBeenCalledWith("canvas-3");
  });

  it("shows a recoverable error when the selected document load fails", async () => {
    const firstDocument = canvasDocumentWithImage();
    const secondDocument = canvasDocumentWithoutObjects(
      "canvas-2",
      "Second canvas",
    );
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    listCanvasDocuments.mockResolvedValue([firstDocument, secondDocument]);
    getCanvasDocument.mockImplementation((documentId: string) =>
      documentId === firstDocument.id
        ? Promise.resolve(firstDocument)
        : Promise.reject(new Error("secret load response")),
    );

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Second canvas" }));
    await flushAsyncWork();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't load this canvas.",
    );
    expect(
      screen.getByRole("button", { name: "Retry load" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret load response/i)).not.toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();

    getCanvasDocument.mockImplementation((documentId: string) =>
      Promise.resolve(
        documentId === firstDocument.id ? firstDocument : secondDocument,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry load" }));
    await flushAsyncWork();

    expect(getCanvasDocument).toHaveBeenCalledTimes(3);
    expect(screen.getByText("Canvas objects: none")).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("keeps the newest snapshot saving when an older save resolves", async () => {
    const document = canvasDocumentWithImage();
    const firstSave = createDeferred<typeof document>();
    const secondSave = createDeferred<typeof document>();

    getCanvasDocument.mockResolvedValue(document);
    saveCanvasDocument
      .mockImplementationOnce(() => firstSave.promise)
      .mockImplementationOnce(() => secondSave.promise);

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(
      await screen.findByText("Canvas objects: image-1"),
    ).toBeInTheDocument();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();

    expect(saveCanvasDocument).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Saving...")).toBeInTheDocument();

    expect(saveCanvasDocument.mock.calls[0][3]).toBe(0);
    firstSave.resolve({ ...document, revision: 1 });
    await flushAsyncWork();

    expect(saveCanvasDocument).toHaveBeenCalledTimes(2);
    expect(saveCanvasDocument.mock.calls[1][3]).toBe(1);
    expect(screen.getByText("Saving...")).toBeInTheDocument();

    secondSave.resolve(document);
    await flushAsyncWork();
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("waits for an earlier mount's disk save before reopening and editing the document", async () => {
    const document = canvasDocumentWithImage();
    let disk: CanvasDocumentContent = structuredClone(document.content);
    const oldPreview = createDeferred<string>();
    getCanvasDocument.mockImplementation(async () => ({
      ...document,
      content: structuredClone(disk),
    }));
    exportCanvasFrame.mockImplementationOnce(() => oldPreview.promise);
    saveCanvasDocument.mockImplementation(
      async (_id: string, snapshot: CanvasDocumentContent) => {
        disk = structuredClone(snapshot);
        return document;
      },
    );
    const old = render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();
    old.unmount();
    vi.useRealTimers();
    render(<CanvasPage />, { wrapper: TestWrapper });
    await flushAsyncWork();
    expect(screen.getByText("Loading canvas...")).toBeInTheDocument();
    expect(getCanvasDocument).toHaveBeenCalledTimes(1);
    await act(async () => oldPreview.resolve("old-preview"));
    await screen.findByText("Canvas objects: image-1");
    expect(getCanvasDocument).toHaveBeenCalledTimes(2);
    expect(disk.layers[0].objects[0]).toMatchObject({ x: 112 });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();
    expect(disk.layers[0].objects[0]).toMatchObject({ x: 124, y: 66 });
  });

  it("blocks reopening after an earlier mount's save fails and retries that exact save before reading", async () => {
    const document = canvasDocumentWithImage();
    let disk: CanvasDocumentContent = structuredClone(document.content);
    const oldSave = createDeferred<typeof document>();
    getCanvasDocument.mockImplementation(async () => ({
      ...document,
      content: structuredClone(disk),
    }));
    saveCanvasDocument.mockImplementationOnce(() => oldSave.promise).mockImplementation(
      async (_id: string, snapshot: CanvasDocumentContent) => {
        disk = structuredClone(snapshot);
        return document;
      },
    );
    const old = render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await advanceAutosave();
    old.unmount();
    vi.useRealTimers();
    render(<CanvasPage />, { wrapper: TestWrapper });
    await flushAsyncWork();
    await act(async () => oldSave.reject(new Error("disk unavailable")));
    expect(
      await screen.findByText("Couldn't load this canvas."),
    ).toBeInTheDocument();
    expect(getCanvasDocument).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Retry load" }));
    await screen.findByText("Canvas objects: image-1");
    expect(disk.layers[0].objects[0]).toMatchObject({ x: 112, y: 58 });
    expect(getCanvasDocument).toHaveBeenCalledTimes(2);
  });

  it("keeps an ambiguously rejected submission pending and recovers its successful backend result", async () => {
    editImage.mockRejectedValueOnce(new Error("IPC reply lost"));
    getCanvasGenerationStatus.mockResolvedValue({
      generation_id: "durable-job",
      status: "running",
      error: null,
      images: [],
    });
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: none");
    fireEvent.change(screen.getByLabelText("Generation prompt"), {
      target: { value: "draw" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Generation" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(getCanvasGenerationStatus).toHaveBeenCalledWith(
        "canvas-1",
        expect.any(String),
      ),
    );
    expect(await screen.findByText(/IPC reply lost/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Generating..." }),
    ).toBeDisabled();
    expect(
      saveCanvasDocument.mock.calls.at(-1)?.[1].generation_requests[0],
    ).toMatchObject({ status: "pending", generation_id: "durable-job" });
    getCanvasGenerationStatus.mockResolvedValue({
      generation_id: "durable-job",
      status: "completed",
      error: null,
      images: [
        {
          id: "recovered",
          file_path: "/recovered.png",
          width: 100,
          height: 100,
        },
      ],
    });
    await waitFor(
      () =>
        expect(
          screen.getByText(/Canvas objects: canvas-result:/),
        ).toBeInTheDocument(),
      { timeout: 3000 },
    );
    await flushAsyncWork();
    expect(editImage).toHaveBeenCalledTimes(1);
    expect(
      saveCanvasDocument.mock.calls.at(-1)?.[1].generation_requests[0].status,
    ).toBe("completed");
  });

  it("reconciles a failed canvas request after manual save recovery and does not insert again on reopen", async () => {
    const document = canvasDocumentWithImage();
    let disk: CanvasDocumentContent = structuredClone(document.content);
    disk.generation_requests = [{
      request_id: "recover-request", generation_id: "recover-generation", project_id: "project-1",
      frame: disk.frame, prompt: "Recover this drawing", status: "failed", image_ids: [],
      error: "Image save failed", created_at: "2026-05-12T00:00:00Z",
    }];
    getCanvasDocument.mockImplementation(async () => ({ ...document, content: structuredClone(disk) }));
    saveCanvasDocument.mockImplementation(async (_id: string, content: CanvasDocumentContent) => {
      disk = structuredClone(content);
      return document;
    });
    getCanvasGenerationStatus.mockResolvedValue({ generation_id: "recover-generation", status: "failed", error: "Image save failed", images: [] });
    const mounted = render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    await waitFor(() => expect(getCanvasGenerationStatus).toHaveBeenCalledWith("canvas-1", "recover-request"));
    getCanvasGenerationStatus.mockResolvedValue({
      generation_id: "recover-generation", status: "succeeded", error: null,
      images: [{ id: "recovered", file_path: "/recovered.png", width: 100, height: 100 }],
    });
    await act(async () => generationCompleteListeners.forEach(listener => listener()));
    await waitFor(() => expect(screen.getByText(/Canvas objects: canvas-result:recover-request:recovered/)).toBeInTheDocument());
    await flushAsyncWork();
    expect(disk.generation_requests?.[0]).toMatchObject({ status: "completed", image_ids: ["recovered"] });
    expect(disk.layers.flatMap(layer => layer.objects).filter(object => object.id === "canvas-result:recover-request:recovered")).toHaveLength(1);
    mounted.unmount();
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText(/Canvas objects: canvas-result:recover-request:recovered/);
    await flushAsyncWork();
    expect(disk.layers.flatMap(layer => layer.objects).filter(object => object.id === "canvas-result:recover-request:recovered")).toHaveLength(1);
    expect(editImage).not.toHaveBeenCalled();
  });

  it("clears external selection when its layer becomes locked", async () => {
    getCanvasDocument.mockResolvedValueOnce(canvasDocumentWithImage());

    render(<CanvasPage />, { wrapper: TestWrapper });

    expect(await screen.findByText("1 object")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    expect(
      await screen.findByText("Selected objects: image-1"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Layers" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock Layer" }));

    expect(
      await screen.findByText("Selected objects: none"),
    ).toBeInTheDocument();
  });

it("flushes a dirty mounted canvas while its autosave timer is pending", async () => {
  getCanvasDocument.mockResolvedValue(canvasDocumentWithImage());
  render(<CanvasPage />, { wrapper: TestWrapper });
  await screen.findByText("Canvas objects: image-1");
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("button", {name: "select image"}));
  fireEvent.click(screen.getByRole("button", {name: "move selection"}));
  expect(saveCanvasDocument).not.toHaveBeenCalled();
  await act(async () => { await flushCanvasSaves(); });
  expect(saveCanvasDocument.mock.calls[0][1].layers[0].objects[0]).toMatchObject({x:112,y:58});
  vi.useRealTimers(); cleanup();
});

  it("relinks a missing image into managed storage without changing its transform", async () => {
    const document = canvasDocumentWithImage();
    getCanvasDocument.mockResolvedValue({ ...document, missing_assets: [{ object_id: "image-1", image_path: "/tmp/image-1.png" }] });
    pickSourceImages.mockResolvedValue(["/new/replacement.png"]);
    render(<CanvasPage />, { wrapper: TestWrapper });
    fireEvent.click(await screen.findByRole("button", { name: /canvas.relinkAsset/ }));
    await waitFor(() => expect(saveCanvasDocument).toHaveBeenCalled());
    expect(importCanvasAsset).toHaveBeenCalledWith("/new/replacement.png");
    expect(saveCanvasDocument.mock.calls[0][1].layers[0].objects[0]).toMatchObject({
      id: "image-1", asset_id: "asset-1", image_path: "/managed/new/replacement.png",
      x: 100, y: 50, width: 100, height: 100, rotation: 0, opacity: 1,
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: /canvas.relinkAsset/ })).not.toBeInTheDocument());
  });

  function stubTwoPromoRequests(status: "pending" | "failed") {
    const content = structuredClone(promoFixture) as CanvasDocumentContent;
    content.generation_requests = content.promo!.variants.map((v) => {
      const source = {
        id: v.id + "-source",
        path: "/" + v.id + ".png",
        width: 1080,
        height: 960,
      };
      v.source = source;
      return {
        request_id: v.id + "-request",
        frame: content.frame,
        project_id: "project-1",
        status,
        prompt: v.label,
        created_at: new Date().toISOString(),
        image_ids: [],
        source_image_path: source.path,
        promoTarget: {
          ...makeTarget(content, v, "concept"),
          inputImage: source,
        },
      };
    });
    getCanvasDocument.mockResolvedValue({
      ...canvasDocumentWithImage(),
      content,
    });
  }

  it("opens an existing design document in the regular canvas from a saved design link", async () => {
    const previous = window.location.href;
    window.history.replaceState(null, "", "/canvas?document=canvas-1&promo=layout");
    try {
      stubTwoPromoRequests("failed");
      render(<CanvasPage />, { wrapper: TestWrapper });
      await screen.findByText("Canvas stage");
      await waitFor(() => expect(getCanvasDocument).toHaveBeenCalledWith("canvas-1"));
      expect(screen.queryByRole("button", { name: "promoLayout.workspace" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "promoLayout.generate" })).not.toBeInTheDocument();
    } finally {
      window.history.replaceState(null, "", previous);
    }
  });

  function twoPromoRequests(status: "pending" | "failed") {
    stubTwoPromoRequests(status);
    return renderHook(
      () => {
        const session = useCanvasDocumentSession(null);
        return { session, generation: useCanvasGeneration(session, null) };
      },
      { wrapper: TestWrapper },
    );
  }

  it("offers settings for the selected model and return document; configured output reaches the job", async ({ onTestFinished }) => {
    const toggle = vi.spyOn(designMode, "designModeEnabled").mockReturnValue(true);
    onTestFinished(() => toggle.mockRestore());
    stubTwoPromoRequests("failed");
    const provider = vi.spyOn(settingsCommands, "getModelProviderProfiles").mockImplementation(async model => ({
      active_provider_id:"studio",
      profiles:[{id:"studio",name:"Studio",api_key:"",api_key_configured: model === "nano-banana",
        endpoint_settings:{mode:"base_url",base_url:"https://generativelanguage.googleapis.com/v1beta/models",generation_url:"",edit_url:""}}]
    }));
    try {
      render(<CanvasPage />, {wrapper:TestWrapper});
      fireEvent.click(await screen.findByRole("button", {name:"promoLayout.generate"}));
      const settings = await screen.findByRole("link", {name:"promoProduction.configure"});
      expect(new URL((settings as HTMLAnchorElement).href).searchParams.get("returnTo")).toBe("/canvas?document=canvas-1&promo=generate");
      const brief = screen.getByRole("textbox", {name:"promoProduction.prompt"});
      fireEvent.change(brief, {target:{value:"Limestone in morning sun"}});
      expect(screen.getByRole("button", {name:"promoProduction.generate"})).toBeDisabled();
      fireEvent.change(screen.getByLabelText("promoProduction.model"), {target:{value:"nano-banana"}});
      await waitFor(() => expect(screen.getByRole("button", {name:"promoProduction.generate"})).toBeEnabled());
      fireEvent.change(screen.getByLabelText("promoProduction.output"), {target:{value:"3:4"}});
      fireEvent.click(screen.getByRole("button", {name:"promoProduction.generate"}));
      await waitFor(() => expect(editImage).toHaveBeenCalledTimes(1));
      expect(editImage.mock.calls[0][0]).toMatchObject({model:"nano-banana",providerProfileId:"studio",aspectRatio:"3:4",prompt:"Limestone in morning sun",sourceImagePaths:["/street.png"]});
    } finally { provider.mockRestore(); }
  });
  it("keeps provider inputs isolated per version while two jobs finish in reverse order", async () => {
    const { result } = twoPromoRequests("failed");
    await waitFor(() => expect(result.current.session.isEditorReady).toBe(true));
    const street = result.current.session.content.generation_requests![0].promoTarget!;
    const entry = result.current.session.content.generation_requests![1].promoTarget!;
    const deferred = createDeferred<unknown>();
    const picture = (id: string) => ({id, file_path: "/" + id + ".png", width: 1024, height: 1024});
    editImage.mockReturnValueOnce(deferred.promise).mockResolvedValueOnce({generation_id: "entry-gen", images: [picture("entry-output")]});
    act(() => result.current.generation.setGenerationParameters({model:"gpt-image-2.6-flare", prompt:"ordinary", advancedOptions:{maskPath:"/unrelated-mask.png"}}));
    let first: Promise<void>;
    act(() => { first = result.current.generation.handlePromoGenerate("Street brief", street, {
      model:"gpt-image-2.6-flare", providerProfileId:"street-provider", size:"1536x1024"
    }); });
    await waitFor(() => expect(editImage).toHaveBeenCalledTimes(1));
    expect(editImage.mock.calls[0][0]).toMatchObject({prompt:"Street brief", providerProfileId:"street-provider", size:"1536x1024", sourceImagePaths:["/street.png"]});
    expect(editImage.mock.calls[0][0].advancedOptions).not.toHaveProperty("maskPath");
    await act(async () => { await result.current.generation.handlePromoGenerate("Duplicate", street); });
    expect(editImage).toHaveBeenCalledTimes(1);
    act(() => {
      const doc = result.current.session.content;
      result.current.session.updateContent({...doc, promo:{...doc.promo!, activeVariantId:"entry"}});
    });
    expect(result.current.generation.isPromoGenerating(entry)).toBe(false);
    const ref = {id:"ref",path:"/style.png",width:128,height:128};
    await act(async () => { await result.current.generation.handlePromoGenerate("Entry brief", {...entry, styleReference:ref}, {
      model:"nano-banana", providerProfileId:"entry-provider", aspectRatio:"9:16"
    }); });
    expect(editImage.mock.calls[1][0]).toMatchObject({model:"nano-banana", aspectRatio:"9:16", providerProfileId:"entry-provider", sourceImagePaths:["/entry.png", "/style.png"]});
    await act(async () => { deferred.resolve({generation_id:"street-gen", images:[picture("street-output")]}); await first; });
    const jobs = result.current.session.content.generation_requests!.slice(2);
    expect(jobs.map(r => [r.prompt, r.promoTarget?.variantId, r.promoCandidates?.[0].imageId])).toEqual([
      ["Street brief", "street","street-output"], ["Entry brief","entry","entry-output"]
    ]);
    expect(result.current.session.content.promo!.activeVariantId).toBe("entry");
  });

  it("retries the selected promotion request with its own prompt, scoped input and fresh ID", async () => {
    const { result } = twoPromoRequests("failed");
    await waitFor(() =>
      expect(result.current.session.isEditorReady).toBe(true),
    );
    await act(async () => {
      await result.current.generation.retryGeneration("entry-request");
    });
    expect(editImage).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.generation.retryGeneration("street-request");
    });
    expect(editImage).toHaveBeenCalledTimes(1);
    expect(editImage.mock.calls[0][0]).toMatchObject({
      prompt: "Street",
      documentId: "canvas-1",
      sourceImagePaths: ["/street.png"],
    });
    expect(editImage.mock.calls[0][0].clientRequestId).not.toBe(
      "street-request",
    );
    expect(
      result.current.session.content.generation_requests?.at(-1)?.promoTarget
        ?.variantId,
    ).toBe("street");
  });

  it("shows queued cancellation on the current variant and replaces it with a retry on acknowledgement", async ({ onTestFinished }) => {
    const toggle = vi.spyOn(designMode, "designModeEnabled").mockReturnValue(true);
    onTestFinished(() => toggle.mockRestore());
    stubTwoPromoRequests("pending");
    let cancelled = false;
    getCanvasGenerationStatus.mockImplementation(async (_doc, id) => ({
      job_id: id + "-job",
      generation_id: id + "-gen",
      status: cancelled && id === "street-request" ? "cancelled" : "queued",
      images: [],
    }));
    cancelGenerationJob.mockImplementation(async () => {
      cancelled = true;
      return {
        id: "street-request-job",
        client_request_id: "street-request",
        source_ref: { document_id: "canvas-1" },
        generation_id: "street-request-gen",
        status: "cancelled",
        cancel_requested_at: "now",
      };
    });
    render(<CanvasPage />, { wrapper: TestWrapper });
    fireEvent.click(
      await screen.findByRole("button", { name: "promoLayout.generate" }),
    );
    expect(
      await screen.findByText("promoProduction.queued"),
    ).toBeInTheDocument();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "promoProduction.cancelGeneration",
      }),
    );
    await waitFor(() =>
      expect(cancelGenerationJob).toHaveBeenCalledExactlyOnceWith(
        "street-request-job",
      ),
    );
    expect(
      await screen.findByRole("button", { name: "promoProduction.retry" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "promoProduction.cancelGeneration",
      }),
    ).not.toBeInTheDocument();
  });

  it.each(["queued", "running"])(
    "uses the scoped %s job identity to cancel one request",
    async (state) => {
      getCanvasGenerationStatus.mockImplementation(async (_doc, req) => ({
        status: state,
        job_id: req + "-job",
        generation_id: req + "-gen",
        images: [],
        cancel_requested: false,
      }));
      cancelGenerationJob.mockResolvedValue({
        id: "street-request-job",
        client_request_id: "street-request",
        source_ref: { document_id: "canvas-1" },
        generation_id: "street-request-gen",
        status: state === "queued" ? "cancelled" : "running",
        cancel_requested_at: "now",
      });
      const { result } = twoPromoRequests("pending");
      await waitFor(() =>
        expect(
          result.current.generation.activeJobs["street-request"]?.status,
        ).toBe(state),
      );
      await act(async () => {
        await result.current.generation.cancelPromoRequest("street-request");
      });
      expect(cancelGenerationJob).toHaveBeenCalledExactlyOnceWith(
        "street-request-job",
      );
      expect(
        result.current.session.content.generation_requests?.map(
          (r) => r.status,
        ),
      ).toEqual([state === "queued" ? "cancelled" : "pending", "pending"]);
      if (state === "running")
        expect(
          result.current.generation.activeJobs["street-request"]
            .cancelRequested,
        ).toBe(true);
    },
  );

  it("cannot cancel an unscoped job or advance an uncertain retry after switching variants", async () => {
    getCanvasGenerationStatus.mockResolvedValue({
      status: "running",
      generation_id: "unscoped",
      images: [],
    });
    const { result } = twoPromoRequests("pending");
    await waitFor(() =>
      expect(result.current.session.isEditorReady).toBe(true),
    );
    await act(async () => {
      await result.current.generation.cancelPromoRequest("street-request");
    });
    expect(cancelGenerationJob).not.toHaveBeenCalled();
    act(() => {
      const doc = result.current.session.content;
      result.current.session.updateContent({
        ...doc,
        generation_requests: doc.generation_requests!.map((r) => ({
          ...r,
          status: "failed",
          error_code: "provider_outcome_unknown",
        })),
      });
    });
    getCanvasGenerationStatus.mockResolvedValue(null);
    await act(async () => {
      await result.current.generation.retryGeneration("street-request");
    });
    expect(result.current.generation.retryReviewRequestId).toBe(
      "street-request",
    );
    act(() => {
      const doc = result.current.session.content;
      result.current.session.updateContent({
        ...doc,
        promo: { ...doc.promo!, activeVariantId: "entry" },
      });
    });
    await act(async () => {
      result.current.generation.confirmRetry();
    });
    expect(editImage).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "rechecks a reviewed edit on the latest revision (compatible: %s)",
    async (compatible) => {
      const local = canvasDocumentWithImage();
      const remote = structuredClone(local);
      remote.revision = 4;
      remote.content.layers[0].name = "Other window's text";
      remote.content.layers[0].locked = !compatible;
      getCanvasDocument.mockResolvedValueOnce(local).mockResolvedValue(remote);
      saveCanvasDocument.mockRejectedValueOnce({
        kind: "CanvasRevisionConflict",
      });
      saveCanvasDocument.mockResolvedValue({ ...remote, revision: 5 });
      const { result } = renderHook(() => useCanvasDocumentSession(null), {
        wrapper: TestWrapper,
      });
      await waitFor(() => expect(result.current.isEditorReady).toBe(true));
      const review = () =>
        result.current.commitReviewedEdit(local.id, (doc) => {
          if (doc.layers[0].locked) throw new Error("Target locked");
          return { ...doc, frame: { ...doc.frame, x: 91 } };
        });
      await act(async () => {
        if (compatible) await review();
        else await expect(review()).rejects.toThrow("Target locked");
      });
      expect(result.current.content.layers[0].name).toBe("Other window's text");
      expect(result.current.hasSaveConflict).toBe(false);
      expect(saveCanvasDocument).toHaveBeenCalledTimes(compatible ? 2 : 1);
      if (compatible) {
        expect(saveCanvasDocument.mock.calls[1][3]).toBe(4);
        expect(result.current.history.past.at(-1)?.layers[0].name).toBe(
          "Other window's text",
        );
        expect(result.current.content.frame.x).toBe(91);
      } else
        expect(result.current.content.frame.x).toBe(remote.content.frame.x);
    },
  );

  it("keeps local edits made while a reviewed edit is checking a conflict", async () => {
    const local = canvasDocumentWithImage();
    const remote = createDeferred<typeof local>();
    getCanvasDocument
      .mockResolvedValueOnce(local)
      .mockReturnValueOnce(remote.promise);
    saveCanvasDocument.mockRejectedValueOnce({
      kind: "CanvasRevisionConflict",
    });
    const { result } = renderHook(() => useCanvasDocumentSession(null), {
      wrapper: TestWrapper,
    });
    await waitFor(() => expect(result.current.isEditorReady).toBe(true));
    let adoption: Promise<void>;
    await act(async () => {
      adoption = result.current.commitReviewedEdit(local.id, (doc) => ({
        ...doc,
        frame: { ...doc.frame, x: 24 },
      }));
    });
    await waitFor(() => expect(getCanvasDocument).toHaveBeenCalledTimes(2));
    act(() => {
      const doc = result.current.content;
      result.current.updateContent({
        ...doc,
        layers: doc.layers.map((l) => ({
          ...l,
          name: "Still editing locally",
        })),
      });
    });
    await act(async () => {
      remote.resolve({ ...local, revision: 3 });
      await expect(adoption).rejects.toThrow("promoLayout.stale");
    });
    expect(result.current.content.layers[0].name).toBe("Still editing locally");
    expect(result.current.hasSaveConflict).toBe(true);
    expect(saveCanvasDocument).toHaveBeenCalledTimes(1);
    // Flush the simulated caller's retained draft before unmounting the harness.
    saveCanvasDocument.mockResolvedValue({ ...local, revision: 4 });
    await act(async () => {
      await flushCanvasSaves();
    });
  });

  it("preserves a conflicted draft as a new canvas without overwriting the remote revision", async () => {
    const document = canvasDocumentWithImage();
    getCanvasDocument.mockResolvedValue(document);
    saveCanvasDocument.mockRejectedValueOnce({ kind: "CanvasRevisionConflict", detail: { expected_revision: 0, actual_revision: 4 } });
    render(<CanvasPage />, { wrapper: TestWrapper });
    await screen.findByText("Canvas objects: image-1");
    fireEvent.click(screen.getByRole("button", { name: "select image" }));
    fireEvent.click(screen.getByRole("button", { name: "move selection" }));
    await act(async () => { await flushCanvasSaves().catch(() => {}); });
    expect(await screen.findByText("canvas.saveConflict")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "canvas.saveCopy" }));
    await waitFor(() => expect(saveCanvasDocument.mock.calls.some((call) => call[0] === "canvas-2")).toBe(true));
    const copy = saveCanvasDocument.mock.calls.find((call) => call[0] === "canvas-2");
    expect(copy?.[1].layers[0].objects[0]).toMatchObject({ x:112, y:58 });
    expect(copy?.[3]).toBe(0);
    expect(saveCanvasDocument.mock.calls.filter((call) => call[0] === "canvas-1")).toHaveLength(1);
    await act(async () => { await flushCanvasSaves(); });
  });

  it("persists the latest canvas body when thumbnail rendering fails", async () => {
    getCanvasDocument.mockResolvedValue(canvasDocumentWithImage());
    exportCanvasFrame.mockRejectedValueOnce(new Error("Preview renderer unavailable"));
    render(<CanvasPage/>, {wrapper:TestWrapper});
    await screen.findByText("Canvas objects: image-1");
    fireEvent.click(screen.getByRole("button", {name:"select image"}));
    fireEvent.click(screen.getByRole("button", {name:"move selection"}));
    await act(async()=>{await flushCanvasSaves();});
    expect(saveCanvasDocument).toHaveBeenCalledWith("canvas-1",expect.objectContaining({layers:[expect.objectContaining({objects:[expect.objectContaining({x:112,y:58})]})]}),null,0);
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("restores an unmounted conflicted draft so it can be saved as a copy", async () => {
    const document = canvasDocumentWithImage();
    const pending = createDeferred<typeof document>();
    getCanvasDocument.mockResolvedValue(document);
    saveCanvasDocument.mockReturnValueOnce(pending.promise);
    const old = render(<CanvasPage/>, {wrapper:TestWrapper});
    await screen.findByText("Canvas objects: image-1");
    fireEvent.click(screen.getByRole("button", {name:"select image"}));
    fireEvent.click(screen.getByRole("button", {name:"move selection"}));
    old.unmount();
    await waitFor(()=>expect(saveCanvasDocument).toHaveBeenCalledTimes(1));
    await act(async()=>pending.reject({kind:"CanvasRevisionConflict",detail:{expected_revision:0,actual_revision:4}} as unknown as Error));
    render(<CanvasPage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"canvas.saveCopy"}));
    await waitFor(()=>expect(saveCanvasDocument.mock.calls.some(call=>call[0]==="canvas-2")).toBe(true));
    expect(saveCanvasDocument.mock.calls.find(call=>call[0]==="canvas-2")?.[1].layers[0].objects[0]).toMatchObject({x:112,y:58});
    expect(saveCanvasDocument.mock.calls.filter(call=>call[0]==="canvas-1")).toHaveLength(1);
    await act(async()=>{await flushCanvasSaves();});
  });
  it("flushes an edit made in the same React batch before a render commits", async () => {
    getCanvasDocument.mockResolvedValue(canvasDocumentWithImage());
    render(<CanvasPage/>, {wrapper:TestWrapper});
    await screen.findByText("Canvas objects: image-1");
    fireEvent.click(screen.getByRole("button", {name:"select image"}));
    await act(async()=>{
      fireEvent.click(screen.getByRole("button", {name:"move selection"}));
      await flushCanvasSaves();
    });
    expect(saveCanvasDocument.mock.calls[0][1].layers[0].objects[0]).toMatchObject({x:112,y:58});
  });

});
