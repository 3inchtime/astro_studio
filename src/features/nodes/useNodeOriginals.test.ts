import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { makeNode, readSavedGraph, saveGraph, type WorkflowGraph } from "./graph";
import { updateNodeJob } from "./nodeJobs";
import { useNodeOriginals } from "./useNodeOriginals";

const api = vi.hoisted(() => ({ native: vi.fn(), byRequest: vi.fn(), byOutput: vi.fn() }));
vi.mock("../../lib/desktop", async importOriginal => ({ ...await importOriginal<object>(), hasTauriRuntime: api.native }));
vi.mock("../../lib/recipeApi", () => ({ getGenerationRecipeForRequest: api.byRequest, getGenerationRecipeForOutput: api.byOutput }));

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
});

it("keeps multi-input origins on each completed result after rerunning and removing upstream nodes offline", () => {
  const node = { ...makeNode("generate", 0, 0), clientRequestId: "first" };
  const job = { scope: "chat", conversation: "chat", project: null, nodeId: node.id, requestId: "first" };
  const upstream = { ...makeNode("reference", 1, 1), path: "changed.png" };
  saveGraph(job.scope, { version: 1, nodes: [upstream, node], edges: [{ source: upstream.id, target: node.id }] });
  updateNodeJob(job, { clientRequestId: undefined, resultPath: "one", results: ["one", "two"], resultOriginalPaths: ["a", "b"] });
  const graph = readSavedGraph(job.scope)!;
  const generator = graph.nodes.find(n => n.id === node.id)!;
  generator.clientRequestId = "second";
  saveGraph(job.scope, { ...graph, nodes: graph.nodes.filter(n => n !== graph.nodes[0]), edges: [] });
  updateNodeJob({ ...job, requestId: "second" }, { clientRequestId: undefined, resultPath: "three", results: ["three"], resultOriginalPaths: [] });
  const restored = readSavedGraph(job.scope)!;
  const oldSnapshot = restored.nodes.find(n => n.snapshotRequestId === "first")!;
  oldSnapshot.localImages = [{ id: "added", path: "unrelated" }];
  const { result, rerender } = renderHook(({ node, path }) => useNodeOriginals(restored, node, path), {
    initialProps: { node: oldSnapshot, path: "two" },
  });
  expect(result.current).toEqual({ loading: false, failed: false, originalPaths: ["a", "b"] });
  rerender({ node: oldSnapshot, path: "unrelated" });
  expect(result.current.originalPaths).toEqual([]);
  rerender({ node: restored.nodes[0], path: "three" });
  expect(result.current.originalPaths).toEqual([]);
  expect(api.byRequest).not.toHaveBeenCalled();
});

it("uses the original saved recipe for older snapshots and looks up a migrated result by file path", async () => {
  api.native.mockReturnValue(true);
  const gen = { ...makeNode("generate", 0, 0), resultPath: "old.png" };
  const snap = { ...makeNode("reference", 0, 0), snapshotSourceId: gen.id, snapshotRequestId: "request",
    localImages: [{ id: "0", path: "old.png" }] };
  const graph: WorkflowGraph = { version: 1, nodes: [gen, snap], edges: [] };
  api.byRequest.mockResolvedValue({ source_image_paths: ["before"] });
  api.byOutput.mockResolvedValue({ source_image_paths: ["legacy-original"] });
  const { result, rerender } = renderHook(() => useNodeOriginals(graph, gen, gen.resultPath));
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.originalPaths).toEqual(["before"]));
  expect(api.byRequest).toHaveBeenCalledWith("request");
  snap.snapshotRequestId = "legacy-output";
  rerender();
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.originalPaths).toEqual(["legacy-original"]));
  expect(api.byOutput).toHaveBeenCalledWith("old.png");
});

it("retains the previous edit's originals while a new model comparison is waiting", async () => {
  const { createModelComparison } = await import("./graphComparison");
  const source = { ...makeNode("generate", 0, 0), text: "edit", resultPath: "previous", results: ["previous"],
    resultOriginalPaths: ["original"], localImages: [{ id: "new", path: "changed" }] };
  const graph: WorkflowGraph = { version: 1, nodes: [source], edges: [] };
  const batch = createModelComparison(graph, source.id, ["gpt-image-2", "nano-banana-2"]);
  const branch = batch.branches[0];
  expect(branch.comparisonRequest?.paths).toEqual(["changed"]);
  const { result } = renderHook(() => useNodeOriginals(batch.graph, branch, "previous"));
  expect(result.current.originalPaths).toEqual(["original"]);
});
