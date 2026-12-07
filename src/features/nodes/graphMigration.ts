import { availablePosition, column } from "./graphLayout";
import type { WorkflowGraph, WorkflowNode } from "./graph";

export function upgradeCombinedGenerators(graph: WorkflowGraph): WorkflowGraph {
  const combined = graph.nodes.filter(node => node.kind === "textToImage" || node.kind === "imageToImage");
  if (!combined.length) return graph;

  const nodes = [...graph.nodes];
  const edges = [...graph.edges];
  const ids = new Set(nodes.map(node => node.id));

  function addCompanion(source: WorkflowNode, role: "prompt" | "inputs" | "output", patch: Partial<WorkflowNode>) {
    const baseId = source.id + "~" + role;
    let id = baseId;
    for (let suffix = 2; ids.has(id); suffix++) id = baseId + suffix;
    ids.add(id);
    const kind = role === "prompt" ? "text" : "reference";
    const output = role === "output";
    const position = availablePosition(nodes, kind, source.x + (output ? column : -column), source.y);
    nodes.push({ id, kind, ...position, model: source.model, text: "", path: "", ...patch });
    edges.push(output ? { source: source.id, target: id } : { source: id, target: source.id });
    return id;
  }

  for (const old of combined) {
    const { localImages, inputOrder, ...rest } = old;
    const generator: WorkflowNode = { ...rest, kind: "generate", text: "" };
    nodes[nodes.indexOf(old)] = generator;
    addCompanion(old, "prompt", { text: old.text });
    const needsEmptyReference = old.kind === "imageToImage" && !graph.edges.some(edge => edge.target === old.id);
    if (localImages?.length || needsEmptyReference) {
      const refId = addCompanion(old, "inputs", { localImages: localImages ?? [],
        inputOrder: inputOrder?.filter(id => id.startsWith("local:")) });
      generator.inputOrder = inputOrder?.map(id => {
        if (!id.startsWith("local:")) return id;
        return id === "local:legacy" ? "node:" + refId : "node:" + refId + "/" + id;
      });
    } else {
      generator.inputOrder = inputOrder;
    }

    const paths = old.results?.filter(Boolean) ?? [];
    if (old.resultPath && !paths.includes(old.resultPath)) paths.push(old.resultPath);
    if (paths.length) {
      addCompanion(old, "output", { snapshotSourceId: old.id, snapshotRequestId: "legacy-output",
        localImages: paths.map((path, index) => ({ id: String(index), path })) });
    }
  }
  return { ...graph, nodes, edges };
}
