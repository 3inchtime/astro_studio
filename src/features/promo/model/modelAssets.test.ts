import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { importDroppedModel, pickGlb } from "./modelAssets";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../../lib/desktop", () => ({ hasTauriRuntime: () => true }));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("uses validated metadata from the native picker without fetching the full model before rendering", async () => {
  const fetchFile = vi.fn();
  vi.stubGlobal("fetch", fetchFile);
  const portable = { unit: "mm", grounded: true, studioEnvironment: false };
  vi.mocked(invoke).mockResolvedValue({ id: "m", file_path: "/managed/m.glb", original_name: "Large.GLB", portable });
  await expect(pickGlb()).resolves.toEqual({ modelAssetId: "m", path: "/managed/m.glb", name: "Large.GLB", portable });
  expect(fetchFile).not.toHaveBeenCalled();
});

it("passes a Finder drop to the native selection registry without copying its contents through the webview", async () => {
  vi.mocked(invoke).mockResolvedValue({ id: "m", file_path: "/managed/m.json", original_name: "Scene.json" });
  await expect(importDroppedModel("/drop/Scene.json")).resolves.toMatchObject({ name: "Scene.json", modelAssetId: "m" });
  expect(invoke).toHaveBeenCalledWith("pick_promo_model", { droppedPath: "/drop/Scene.json" });
});

it("reports native validation failures consistently for binary drops and file selection", async () => {
  vi.mocked(invoke).mockRejectedValue({ kind: "Validation", detail: { message: "modelTooLarge" } });
  const file = { name: "model.glb", size: 8, arrayBuffer: async () => new ArrayBuffer(8) } as File;
  await expect(importDroppedModel(file)).rejects.toThrow("modelTooLarge");
  await expect(pickGlb()).rejects.toThrow("modelTooLarge");
});
