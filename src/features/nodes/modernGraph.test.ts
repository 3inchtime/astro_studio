import { beforeEach, expect, it } from "vitest";
import { connectNodes, initialGraph, makeNode, resolveInputs, saveGraph, loadGraph, type WorkflowGraph } from "./graph";
import { bindFrameDocument, publishNodeFrame, readFrameDocument, readFrameInputs, readFrameTarget } from "./frameBridge";

beforeEach(() => localStorage.clear());

it("starts with a prompt connected to an image generator", () => {
  const graph = initialGraph();
  const [prompt, generator] = graph.nodes;
  expect(graph.nodes.map(node => node.kind)).toEqual(["text", "generate"]);
  expect(graph.edges).toEqual([{ source: prompt.id, target: generator.id }]);
  prompt.text = "desk";
  expect(resolveInputs(graph, generator.id)).toEqual({ prompt: "desk", paths: [] });
});

it("flattens reference images in order and keeps published batches independent of the producer", () => {
  const graph = initialGraph();
  const [prompt, generator] = graph.nodes;
  prompt.text = "blend";
  const previous = { ...makeNode("generate", 0, 0), resultPath: "newer.png" };
  const reference = { ...makeNode("reference", 0, 0), snapshotSourceId: previous.id,
    localImages: [{ id: "a", path: "a.png" }, { id: "b", path: "b.png" }], inputOrder: ["local:b", "local:a"] };
  const frame = { ...makeNode("model", 0, 0), resultPath: "frame.png" };
  const canvas = makeNode("canvas", 0, 0);
  graph.nodes.push(previous, reference, frame, canvas);
  let connected = connectNodes(graph, previous.id, reference.id);
  connected = connectNodes(connected, frame.id, reference.id);
  connected = connectNodes(connected, reference.id, generator.id);
  connected = connectNodes(connected, reference.id, canvas.id);
  saveGraph("batch", connected);
  const paths = ["b.png", "a.png", "frame.png"];
  expect(resolveInputs(loadGraph("batch"), generator.id).paths).toEqual(paths);
  expect(readFrameInputs({ scope: "batch", nodeId: canvas.id }).map(image => image.path)).toEqual(paths);
});

it("resolves numbered local and connected images in the saved order", () => {
  const source = makeNode("model", 0, 0);
  const edit = makeNode("imageToImage", 0, 0);
  edit.text = "blend";
  edit.localImages = [{ id: "one", path: "a.png" }, { id: "two", path: "b.png" }];
  edit.inputOrder = ["local:two", "node:" + source.id, "local:one"];
  const graph: WorkflowGraph = { version: 1, nodes: [source, edit], edges: [{ source: source.id, target: edit.id }] };
  const scope = "one";
  saveGraph(scope, graph);
  expect(() => resolveInputs(graph, edit.id)).toThrow("missingImage");
  const target = readFrameTarget("?" + new URLSearchParams({ nodeScope: scope, nodeId: source.id }))!;
  bindFrameDocument(target, "model", "doc");
  publishNodeFrame(target, "model", "doc", "/frame-1.png");
  expect(resolveInputs(loadGraph(scope), edit.id).paths).toEqual(["b.png", "/frame-1.png", "a.png"]);
  expect(() => publishNodeFrame(target, "model", "other", "wrong.png")).toThrow();
});

it("feeds a fixed view into a canvas, preserves its previous output until publish, and rejects cycles", () => {
  const model = makeNode("model", 0, 0);
  const canvas = makeNode("canvas", 0, 0);
  const edit = makeNode("imageToImage", 0, 0);
  let graph: WorkflowGraph = { version: 1, nodes: [model, canvas, edit], edges: [] };
  graph = connectNodes(graph, model.id, canvas.id);
  graph = connectNodes(graph, canvas.id, edit.id);
  expect(() => connectNodes(graph, edit.id, canvas.id)).toThrow("cycle");
  const scope = "project";
  saveGraph(scope, graph);
  const target = { scope, nodeId: canvas.id };
  expect(readFrameInputs(target)).toEqual([{id: model.id, path: ""}]);
  bindFrameDocument(target, "canvas", "layout");
  publishNodeFrame(target, "canvas", "layout", "/composite.png");
  bindFrameDocument(target, "canvas", "layout");
  expect(loadGraph(scope).nodes[1].resultPath).toBe("/composite.png");
});

it("restores distinct fixed views for nodes referencing the same document", () => {
  const scope = "session";
  const a = makeNode("canvas", 0, 0);
  const b = makeNode("canvas", 0, 0);
  const c = makeNode("model", 0, 0);
  saveGraph(scope, { version: 1, nodes: [a,b,c], edges: [] });
  for (const [i, node] of [a,b].entries()) {
    const target = { scope, nodeId: node.id };
    bindFrameDocument(target, "canvas", "layout");
    publishNodeFrame(target, "canvas", "layout", "frame-" + i, { x: i, y: 0, width: 200, height: 250, aspect: "4:5" });
  }
  expect(readFrameDocument({ scope, nodeId: a.id }, "canvas")?.fixedFrame?.x).toBe(0);
  expect(readFrameDocument({ scope, nodeId: b.id }, "canvas")?.fixedFrame?.x).toBe(1);
  const camera = { scope, nodeId: c.id };
  bindFrameDocument(camera, "model", "desk");
  publishNodeFrame(camera, "model", "desk", "desk.png", "front");
  expect(readFrameDocument(camera, "model")?.cameraId).toBe("front");
  expect(readFrameDocument(camera, "canvas")).toBeNull();
});

it("keeps prior workflow outputs and requires an explicit choice when a saved model is retired", () => {
  const graph = initialGraph();
  const node = graph.nodes[1];
  Object.assign(node, { text: "desk", model: "retired-provider-model", resultPath: "/history.png" });
  saveGraph("old-catalog", graph);
  const restored = loadGraph("old-catalog");
  expect(restored.nodes[1]).toMatchObject({ id: node.id, text: "desk", resultPath: "/history.png", unavailableModel: "retired-provider-model" });
  expect(() => resolveInputs(restored, node.id)).toThrow("unavailableModel");
});

it("upgrades combined generators in place with ordered inputs, active jobs and independent previous outputs", () => {
  const source = { ...makeNode("textToImage", 0, 0), text: "source", resultPath: "/pick.png", results: ["/first.png", "/pick.png"] };
  const frame = { ...makeNode("canvas", 0, 0), resultPath: "/frame.png" };
  const reference = { ...makeNode("reference", 0, 620), id: source.id + "~prompt", path: "/direct.png" };
  const edit = { ...makeNode("imageToImage", 680, 0), text: "combine", clientRequestId: "active", jobId: "job",
    submittedInputs: "hash", resultInputs: "old-hash", resultPath: "/old.png",
    localImages: [{ id: "a", path: "/a.png" }, { id: "b", path: "/b.png" }],
    inputOrder: ["local:b", "node:" + source.id, "node:" + reference.id, "local:a", "node:" + frame.id] };
  const graph: WorkflowGraph = { version: 1, nodes: [source, frame, reference, edit], edges: [
    { source: source.id, target: edit.id }, { source: frame.id, target: edit.id }, { source: reference.id, target: edit.id },
  ] };
  saveGraph("legacy-combined", graph);
  const restored = loadGraph("legacy-combined");
  expect(restored.nodes.map(node => node.kind)).not.toContain("textToImage");
  expect(restored.nodes.map(node => node.kind)).not.toContain("imageToImage");
  expect(restored.nodes.find(node => node.id === edit.id)).toMatchObject({ kind: "generate", text: "", clientRequestId: "active", jobId: "job",
    submittedInputs: "hash", resultInputs: "old-hash", resultPath: "/old.png" });
  expect(restored.edges).toEqual(expect.arrayContaining(graph.edges));
  expect(resolveInputs(restored, edit.id)).toEqual(resolveInputs(graph, edit.id));
  expect(resolveInputs(restored, edit.id).paths).toEqual(["/b.png", "/pick.png", "/direct.png", "/a.png", "/frame.png"]);
  expect(resolveInputs(restored, source.id)).toEqual({ prompt: "source", paths: [] });
  const snapshot = restored.nodes.find(node => node.snapshotSourceId === source.id)!;
  expect(snapshot.localImages?.map(image => image.path)).toEqual(source.results);
  expect(restored.nodes.find(node => node.snapshotSourceId === edit.id)?.localImages?.map(image => image.path)).toEqual(["/old.png"]);
  expect(loadGraph("legacy-combined")).toEqual(restored);
  saveGraph("legacy-combined", restored);
  expect(loadGraph("legacy-combined")).toEqual(restored);
});
