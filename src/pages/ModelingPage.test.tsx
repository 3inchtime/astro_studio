import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadGraph, makeNode, saveGraph } from "../features/nodes/graph";
import ModelingPage from "./ModelingPage";

const state = vi.hoisted(() => ({
  search: "", loaded: "first", selected: "first", ready: true, loadError: false,
  navigate: vi.fn(), select: vi.fn(), persist: vi.fn(), publish: undefined as undefined | ((path: string, camera: string) => Promise<void>),
}));

vi.mock("react-router-dom", async original => ({
  ...await original<typeof import("react-router-dom")>(),
  useNavigate: () => state.navigate, useLocation: () => ({ search: state.search }),
}));
vi.mock("../components/layout/AppLayout", () => ({ useLayoutContext: () => ({ activeProjectId: "project" }) }));
vi.mock("../features/nodes/browserImages", () => ({ persistNodeImage: state.persist }));
vi.mock("../features/canvas/useCanvasDocumentSession", () => ({
  useCanvasDocumentSession: () => ({
    content: { promo: { activeVariantId: "v", variants: [{ id: "v" }] } },
    documents: ["first", "second"].map(id => ({ id, name: id })), selectedDocumentId: state.selected,
    loadedDocumentId: state.loaded, isEditorReady: state.ready, hasLoadError: state.loadError,
    history: { past: [], future: [] }, handleSelectDocument: state.select,
    isDocumentReady: (id: string) => state.ready && state.loaded === id && state.selected === id,
  }),
}));
vi.mock("../features/promo/model/ModelDocumentEditor", () => ({
  default: ({ onCapturedSource }: { onCapturedSource: typeof state.publish }) => { state.publish = onCapturedSource; return <div>Viewer</div>; },
}));

beforeEach(() => {
  state.publish = undefined;
  state.ready = true;
  state.loadError = false;
  state.selected = state.loaded = "first";
  const node = { ...makeNode("model", 0, 0), documentId: "first", resultPath: "old.png" };
  saveGraph("scope", { version: 1, nodes: [node], edges: [] });
  state.search = "?nodeScope=scope&nodeId=" + node.id;
});
afterEach(() => { vi.clearAllMocks(); localStorage.clear(); });

it("keeps the last binding while a new selection is loading or fails; binds after the correct document opens", async () => {
  const { rerender } = render(<ModelingPage />);
  await act(async () => fireEvent.change(screen.getByRole("combobox"), { target: { value: "second" } }));
  expect(state.select).toHaveBeenCalledWith("second");
  expect(loadGraph("scope").nodes[0].documentId).toBe("first");
  state.ready = false; state.loadError = true; state.selected = "second";
  rerender(<ModelingPage />);
  expect(loadGraph("scope").nodes[0].documentId).toBe("first");
  state.ready = true; state.loadError = false; state.loaded = "second";
  rerender(<ModelingPage />);
  expect(loadGraph("scope").nodes[0].documentId).toBe("second");
});

it.each(["unmount", "switch"])("discards late publication after %s and preserves the previous output", async action => {
  let resolve!: (key: string) => void;
  state.persist.mockImplementation(() => new Promise<string>(done => { resolve = done; }));
  const ui = render(<ModelingPage />);
  await screen.findByText("Viewer");
  const pending = state.publish!("new.png", "camera");
  if (action === "unmount") ui.unmount();
  else await act(async () => fireEvent.change(screen.getByRole("combobox"), { target: { value: "second" } }));
  resolve("stored.png");
  await pending;
  expect(loadGraph("scope").nodes[0]).toMatchObject({ documentId: "first", resultPath: "old.png" });
  expect(state.navigate).not.toHaveBeenCalled();
});
