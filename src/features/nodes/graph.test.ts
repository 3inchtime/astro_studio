import { legacyGraph } from "./legacyGraph.fixture";
import { beforeEach, describe, expect, it } from "vitest";
import {
  connectNodes, GraphError, loadGraph, makeNode, removeGraph, resolveInputs, saveGraph,
  type WorkflowGraph, type WorkflowNode,
} from "./graph";

function graphWith(...nodes: WorkflowNode[]): WorkflowGraph {
  return { version: 1, nodes, edges: [] };
}

function expectCode(operation: () => unknown, code: GraphError["code"]) {
  expect(operation).toThrow(expect.objectContaining({ name: "GraphError", code }));
}

describe("workflow connections", () => {
  it("preserves the prompt and generator from a legacy project", () => {
    const graph = legacyGraph();
    const [text, generator] = graph.nodes;
    expect(text.kind).toBe("text");
    expect(generator.kind).toBe("generate");
    expect(generator.x - text.x).toBeGreaterThanOrEqual(300);
    expect(graph.edges).toEqual([{ source: text.id, target: generator.id }]);
    expect(text.id).not.toBe(legacyGraph().nodes[0].id);
  });

  it("rejects missing endpoints, duplicate edges, invalid targets and self-connections", () => {
    const graph = legacyGraph();
    const [text, generator] = graph.nodes;
    expectCode(() => connectNodes(graph, "missing", generator.id), "missingNode");
    expectCode(() => connectNodes(graph, generator.id, "missing"), "missingNode");
    expectCode(() => connectNodes(graph, generator.id, generator.id), "self");
    expectCode(() => connectNodes(graph, text.id, generator.id), "duplicate");
    expectCode(() => connectNodes(graph, generator.id, text.id), "invalidTarget");
  });

  it("allows branching and merging but rejects indirect cycles", () => {
    const [a, b, c, d] = Array.from({ length: 4 }, () => makeNode("generate", 0, 0));
    const start = graphWith(a, b, c, d);
    let graph = start;
    for (const [source, target] of [[a, b], [a, c], [b, d], [c, d]]) {
      graph = connectNodes(graph, source.id, target.id);
    }
    expect(start.edges).toEqual([]);
    expect(graph.edges).toHaveLength(4);
    expectCode(() => connectNodes(graph, d.id, a.id), "cycle");
  });
});

describe("generation inputs", () => {
  it("combines connected nonempty prompts, references and previous results in connection order", () => {
    const a = { ...makeNode("text", 0, 0), text: " mist " };
    const blank = makeNode("text", 0, 0);
    const b = { ...a, id: "b", text: "soft light" };
    const ref = { ...makeNode("reference", 0, 0), path: "/外部/image.jpg" };
    const prev = { ...makeNode("generate", 0, 0), resultPath: "/library/result.png" };
    const target = makeNode("generate", 0, 0);
    let graph = graphWith(a, b, ref, prev, target, blank, { ...a, id: "unconnected" });
    for (const node of [prev, b, ref, blank, a]) graph = connectNodes(graph, node.id, target.id);
    expect(resolveInputs(graph, target.id)).toEqual({ prompt: "soft light\n\nmist", paths: [prev.resultPath, ref.path] });
  });

  it("requires a nonempty prompt and an image from each connected image source", () => {
    let graph = legacyGraph();
    const [text, target] = graph.nodes;
    expectCode(() => resolveInputs({ ...graph, edges: [] }, target.id), "missingPrompt");
    text.text = "  ";
    expectCode(() => resolveInputs(graph, target.id), "emptyPrompt");
    text.text = "landscape";
    for (const kind of ["reference", "generate"] as const) {
      const empty = makeNode(kind, 0, 0);
      const attached = connectNodes({ ...graph, nodes: [...graph.nodes, empty] }, empty.id, target.id);
      expectCode(() => resolveInputs(attached, target.id), "missingImage");
    }
    expectCode(() => resolveInputs(graph, text.id), "invalidTarget");
    expectCode(() => resolveInputs(graph, "missing"), "missingNode");
  });

  it("uses the target model's reference limit", () => {
    let graph = legacyGraph();
    const [text, target] = graph.nodes;
    text.text = "compose";
    target.model = "gemini-nano-banana-2.1";
    for (let index = 0; index < 15; index++) {
      const ref = { ...makeNode("reference", 0, 0), path: String(index) };
      graph = connectNodes({ ...graph, nodes: [...graph.nodes, ref] }, ref.id, target.id);
    }
    expectCode(() => resolveInputs(graph, target.id), "tooManyImages");
    target.model = "gpt-image-2";
    expect(resolveInputs(graph, target.id).paths).toHaveLength(15);
  });
});

describe("scoped workflow persistence", () => {
  beforeEach(() => localStorage.clear());

  it("restores a single-image reference in its previous downstream position and keeps it editable", () => {
    const reference = { ...makeNode("reference", 0, 0), path: "old.png" };
    const edit = { ...makeNode("imageToImage", 0, 0), text: "blend",
      localImages: [{ id: "first", path: "first.png" }],
      inputOrder: ["local:first", "node:" + reference.id] };
    const graph = connectNodes(graphWith(reference, edit), reference.id, edit.id);
    saveGraph("old-reference", graph);
    const restored = loadGraph("old-reference");
    expect(restored.nodes[0].localImages).toEqual([{ id: "legacy", path: "old.png" }]);
    expect(resolveInputs(restored, edit.id).paths).toEqual(["first.png", "old.png"]);
    restored.nodes[0].localImages = [];
    saveGraph("old-reference", restored);
    expectCode(() => resolveInputs(loadGraph("old-reference"), edit.id), "missingImage");
  });

  it("preserves job identity and user-deleted nodes across reloads and isolates scopes", () => {
    const graph = legacyGraph();
    Object.assign(graph.nodes[1], { x: -28, jobId: "job-1", clientRequestId: "attempt", resultPath: "/out.png", error: "timeout" });
    saveGraph("chat/1", graph);
    saveGraph("chat/10", graphWith());
    expect(loadGraph("chat/1")).toEqual(graph);
    expect(loadGraph("chat/10")).toEqual(graphWith());
    removeGraph("chat/1");
    expect(loadGraph("chat/1")).not.toEqual(graph);
    expect(loadGraph("chat/10")).toEqual(graphWith());
  });

  it.each([
    ["invalid JSON", () => "{"],
    ["unknown version", (graph: WorkflowGraph) => JSON.stringify({ ...graph, version: 2 })],
    ["invalid node", (graph: WorkflowGraph) => JSON.stringify({ ...graph, nodes: [null] })],
    ["duplicate node", (graph: WorkflowGraph) => JSON.stringify({ ...graph, nodes: [...graph.nodes, graph.nodes[0]] })],
    ["invalid model", (graph: WorkflowGraph) => { graph.nodes[1].model = null as never; return JSON.stringify(graph); }],
    ["invalid coordinates", (graph: WorkflowGraph) => { graph.nodes[0].x = Infinity; return JSON.stringify(graph); }],
    ["invalid job id", (graph: WorkflowGraph) => { graph.nodes[1].jobId = 2 as never; return JSON.stringify(graph); }],
    ["dangling edge", (graph: WorkflowGraph) => { graph.edges[0].source = "missing"; return JSON.stringify(graph); }],
    ["cycle", (graph: WorkflowGraph) => { graph.nodes[0].kind = "generate"; graph.edges.push({ source: graph.nodes[1].id, target: graph.nodes[0].id }); return JSON.stringify(graph); }],
  ])("opens a usable starter for %s", (_, corrupt) => {
    const graph = legacyGraph();
    saveGraph("one", graph);
    const key = localStorage.key(0)!;
    localStorage.setItem(key, corrupt(graph));
    const restored = loadGraph("one");
    expect(restored.nodes.map(node => node.kind)).toEqual(["text", "generate"]);
    expect(restored.edges).toEqual([{ source: restored.nodes[0].id, target: restored.nodes[1].id }]);
    expect(restored.nodes[0].id).not.toBe(graph.nodes[0].id);
  });
});
