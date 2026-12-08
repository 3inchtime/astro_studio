import { expect, it } from "vitest";
import { conversationDraftKey } from "../../lib/providerSettingsDraft";
import { makeNode, readSavedGraph, resolveInputs, saveGraph, type WorkflowGraph } from "./graph";
import { createModelComparison, continueComparisonImage, forkComparisonBranch } from "./graphComparison";
import { updateNodeJob } from "./nodeJobs";

function fixture() {
  const text = { ...makeNode("text", 0, 0), text: "linked text" };
  const reference = { ...makeNode("reference", 0, 600), path: "source.png" };
  const generator = { ...makeNode("generate", 400, 0), text: "local text", imageCount: 8,
    localImages: [{ id: "second", path: "local.png" }], inputOrder: ["local:second", "node:" + reference.id] };
  const graph: WorkflowGraph = { version: 1, nodes: [text, reference, generator],
    edges: [text, reference].map(node => ({ source: node.id, target: generator.id })) };
  return { graph, text, generator };
}

it("freezes the same resolved inputs and independent supported settings on every branch, including after reload", () => {
  const { graph, text, generator } = fixture();
  const batch = createModelComparison(graph, generator.id, ["gpt-image-2.6-flare", "gpt-image-2"]);
  expect(batch.branches[0].id).toBe(generator.id);
  expect(batch.branches.map(branch => branch.comparisonRequest?.parameters.imageCount)).toEqual([8, 1]);
  for (const branch of batch.branches) {
    expect(batch.graph.edges.filter(edge => edge.target === branch.id).map(edge => edge.source)).toEqual(graph.edges.map(edge => edge.source));
    expect(branch.comparisonQueued).toBe(true);
  }
  const edited = { ...batch.graph, nodes: batch.graph.nodes.map(node => node.id === text.id ? { ...node, text: "edited" } : node) };
  saveGraph("batch", edited);
  const restored = readSavedGraph("batch")!;
  for (const branch of batch.branches) {
    expect(resolveInputs(restored, branch.id)).toEqual({ prompt: "local text\n\nlinked text", paths: ["local.png", "source.png"] });
  }
  const fork = forkComparisonBranch(restored, generator.id);
  expect(fork.branch.comparisonId).toBeUndefined();
  expect(resolveInputs(fork.graph, fork.branch.id).prompt).toBe("local text\n\nedited");
  const next = createModelComparison(restored, generator.id, ["gpt-image-2", "gpt-image-2.6-flare"]);
  expect(next.branches.every(branch => branch.id !== generator.id)).toBe(true);
  expect(next.graph.nodes.filter(node => node.comparisonId === batch.comparisonId)).toHaveLength(2);
});

it("publishes one reference per comparison image and continues from only the chosen snapshot", () => {
  const { graph, generator } = fixture();
  const batch = createModelComparison(graph, generator.id, ["gpt-image-2.6-flare", "gpt-image-2"]);
  batch.branches[0].clientRequestId = "request";
  saveGraph("batch", batch.graph);
  const job = { nodeId: generator.id, scope: "batch", conversation: "chat", project: null, requestId: "request" };
  updateNodeJob(job, { clientRequestId: undefined, resultPath: "a.png", results: ["a.png", "b.png"] });
  const completed = readSavedGraph("batch")!;
  const snapshots = completed.nodes.filter(node => node.snapshotRequestId === "request");
  expect(snapshots.map(node => [node.snapshotImageIndex, node.localImages?.map(image => image.path)])).toEqual([[0, ["a.png"]], [1, ["b.png"]]]);
  expect(completed.nodes.find(node => node.id === generator.id)?.comparisonResultRequestId).toBe("request");
  snapshots[1].localImages = [{ id: "added", path: "edited.png" }, { id: "other", path: "another.png" }];
  const next = continueComparisonImage(completed, snapshots[1].id, 1);
  next.nodes[next.nodes.length - 2].text = "brighter";
  expect(resolveInputs(next, next.nodes.at(-1)!.id)).toEqual({ prompt: "brighter", paths: ["b.png"] });
});

it("rejects unsupported reference counts atomically without changing the original graph", () => {
  const { graph, generator } = fixture();
  generator.localImages = Array.from({ length: 15 }, (_, index) => ({ id: String(index), path: "image" + index }));
  const before = JSON.stringify(graph);
  expect(() => createModelComparison(graph, generator.id, ["gpt-image-2", "nano-banana-2"])).toThrow("tooManyImages");
  expect(JSON.stringify(graph)).toBe(before);
});

it("preserves claimed comparison settings and concurrent layout edits when the first receipt assigns a chat", () => {
  const { graph, generator } = fixture();
  const assigned = conversationDraftKey("p", "chat");
  const batch = createModelComparison(graph, generator.id, ["gpt-image-2.6-flare", "gpt-image-2"]);
  const first = batch.branches[0];
  first.clientRequestId = "claim";
  first.comparisonQueued = undefined;
  first.submittedInputs = "frozen";
  saveGraph("unassigned", batch.graph);
  saveGraph(assigned, { ...graph, nodes: graph.nodes.map(node => node.id === generator.id ? { ...node, x: 42 } : node) });
  updateNodeJob({ nodeId: generator.id, scope: "unassigned", project: "p", conversation: null, requestId: "claim" }, { jobId: "job" }, "chat");
  const restored = readSavedGraph(assigned)!;
  expect(restored.nodes.find(node => node.id === generator.id)).toMatchObject({
    x: 42, comparisonId: batch.comparisonId, comparisonRequest: JSON.parse(JSON.stringify(first.comparisonRequest)), submittedInputs: "frozen", jobId: "job",
  });
  expect(restored.nodes.find(node => node.id === batch.branches[1].id)?.comparisonQueued).toBe(true);
  expect(readSavedGraph("unassigned")).toBeNull();
});
