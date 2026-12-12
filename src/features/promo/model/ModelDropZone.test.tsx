import * as desktop from "../../../lib/desktop";
import * as tauri from "@tauri-apps/api/window";
import type { DragDropEvent } from "@tauri-apps/api/webview";
import { PhysicalPosition } from "@tauri-apps/api/dpi";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import ModelDropZone from "./ModelDropZone";
import { MAX_MODEL_BYTES } from "./glb";
import { modelStrings } from "./strings";

vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: vi.fn() }));

it.each(["scene.GLB", "scene.json"])("accepts a 256 MiB %s and rejects the next byte without reading it", name => {
  const words = modelStrings("en");
  const onDropFile = vi.fn();
  render(<ModelDropZone words={words} busy={false} onPick={vi.fn()} onDropFile={onDropFile} />);
  const zone = screen.getByText(words.dropModel).parentElement!;
  function drop(size: number) {
    const file = new File([], name);
    Object.defineProperty(file, "size", { value: size });
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
  }
  drop(256 * 1024 * 1024);
  expect(onDropFile).toHaveBeenCalledOnce();
  drop(256 * 1024 * 1024 + 1);
  expect(onDropFile).toHaveBeenCalledOnce();
  expect(screen.getByRole("alert")).toHaveTextContent(words.modelTooLarge);
});

it("offers click and drop imports and rejects multiselect or oversized files before import", () => {
  const words = modelStrings("zh-CN");
  const onDropFile = vi.fn(), onPick = vi.fn();
  render(<ModelDropZone words={words} busy={false} onPick={onPick} onDropFile={onDropFile} />);
  fireEvent.click(screen.getByText(words.uploadModel));
  expect(onPick).toHaveBeenCalledOnce();
  const zone = screen.getByText(words.dropModel).parentElement!;
  fireEvent.dragOver(zone, { dataTransfer: { types: ["Files"] } });
  expect(zone).toHaveAttribute("data-dragging", "true");
  const file = new File(["model"], "model.glb");
  const drop = (files: File[]) => fireEvent.drop(zone, { dataTransfer: { files } });
  drop([file, file]);
  expect(onDropFile).not.toHaveBeenCalled();
  drop([file]);
  expect(zone).not.toHaveAttribute("data-dragging");
  expect(onDropFile).toHaveBeenCalledWith(file);
  Object.defineProperty(file, "size", { value: MAX_MODEL_BYTES + 1 });
  drop([file]);
  expect(screen.getByRole("alert")).toHaveTextContent(words.modelTooLarge);
  expect(onDropFile).toHaveBeenCalledTimes(1);
});

it("accepts native Finder paths only over the model zone and removes its listener on exit", async () => {
  let receive!: (payload: DragDropEvent) => Promise<void>;
  const unsubscribe = vi.fn();
  vi.spyOn(desktop, "hasTauriRuntime").mockReturnValue(true);
  vi.mocked(tauri.getCurrentWindow).mockReturnValue({
    onDragDropEvent(handler) {
      receive = async payload => { await handler({ event: "test", id: 1, payload }); };
      return Promise.resolve(unsubscribe);
    },
  } as tauri.Window);
  const fetchFile = vi.fn();
  vi.stubGlobal("fetch", fetchFile);
  const words = modelStrings("zh-CN");
  const onDropFile = vi.fn();
  const { unmount } = render(<ModelDropZone words={words} onPick={vi.fn()} onDropFile={onDropFile} busy={false} />);
  const hit = vi.fn().mockReturnValue(document.body);
  Object.defineProperty(document, "elementFromPoint", { value: hit, configurable: true });
  try {
    const position = new PhysicalPosition(400, 300);
    const drop = () => act(() => receive({ type: "drop", paths: ["/tmp/样本.glb"], position }));
    await drop();
    expect(onDropFile).not.toHaveBeenCalled();
    hit.mockReturnValue(screen.getByText(words.dropModel));
    await drop();
    expect(fetchFile).not.toHaveBeenCalled();
    expect(onDropFile).toHaveBeenCalledOnce();
    expect(onDropFile).toHaveBeenCalledWith("/tmp/样本.glb");
    unmount();
    await Promise.resolve();
    expect(unsubscribe).toHaveBeenCalledOnce();
  } finally {
    Reflect.deleteProperty(document, "elementFromPoint");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
