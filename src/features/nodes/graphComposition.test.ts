import { beforeEach, expect, it } from "vitest";
import { publishNodeFrame } from "./frameBridge";
import { continueIteration } from "./graphComposition";
import { makeNode, readSavedGraph, resolveInputs, saveGraph } from "./graph";
import { updateNodeJob } from "./nodeJobs";

beforeEach(() => localStorage.clear());

it.each(["model", "canvas"] as const)("publishes a %s frame with a wired prompt and preserves later edits", kind => {
  const source = { ...makeNode(kind, 0, 0), documentId: "doc" };
  const target = { scope: "project", nodeId: source.id };
  saveGraph(target.scope, { version: 1, nodes: [source], edges: [] });
  function publish(path: string) {
    if (kind === "canvas") publishNodeFrame(target, kind, "doc", path);
    else publishNodeFrame(target, kind, "doc", path);
  }
  publish("first.png");
  const graph = readSavedGraph(target.scope)!;
  const [, reference, prompt, generator] = graph.nodes;
  expect([reference.kind, prompt.kind, generator.kind]).toEqual(["reference", "text", "generate"]);
  expect(graph.edges).toEqual([
    { source: source.id, target: reference.id },
    { source: reference.id, target: generator.id },
    { source: prompt.id, target: generator.id },
  ]);
  expect(prompt.text).toBe("");
  prompt.text = "change lighting";
  reference.y = 500;
  graph.edges = graph.edges.filter(edge => edge.source !== source.id);
  saveGraph(target.scope, graph);
  publish("next.png");
  const next = readSavedGraph(target.scope)!;
  expect(next.nodes.map(node => node.id)).toEqual(graph.nodes.map(node => node.id));
  expect(next.nodes[1].y).toBe(500);
  expect(next.edges).toEqual(graph.edges);
  expect(resolveInputs(next, generator.id)).toEqual({ prompt: prompt.text, paths: ["next.png"] });
});

it("records one reusable multi-image reference per successful request and preserves previous iterations", () => {
  const generator = { ...makeNode("generate", 0, 0), clientRequestId: "first" };
  const job = { nodeId: generator.id, scope: "chat", conversation: "one", project: null, requestId: "first" };
  saveGraph(job.scope, { version: 1, nodes: [generator], edges: [] });
  const complete = { resultPath: "a.png", results: ["a.png", "b.png"], clientRequestId: undefined };
  updateNodeJob(job, complete);
  updateNodeJob(job, complete);
  const first = readSavedGraph(job.scope)!;
  expect(first.nodes).toHaveLength(2);
  const output = first.nodes[1];
  expect(output).toMatchObject({ kind: "reference", snapshotSourceId: generator.id, snapshotRequestId: "first" });
  expect(first.edges).toEqual([{ source: generator.id, target: output.id }]);
  const next = continueIteration(first, output.id);
  next.nodes[2].text = "make warmer";
  next.nodes[0].clientRequestId = "second";
  saveGraph(job.scope, next);
  updateNodeJob({ ...job, requestId: "second" }, { ...complete, resultPath: "c.png", results: ["c.png"] });
  const restored = readSavedGraph(job.scope)!;
  expect(restored.nodes).toHaveLength(5);
  expect(resolveInputs(restored, next.nodes[3].id)).toEqual({ prompt: "make warmer", paths: ["a.png", "b.png"] });
  expect(restored.nodes[4].localImages?.map(image => image.path)).toEqual(["c.png"]);
});
