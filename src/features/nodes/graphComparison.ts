import type { ImageModel } from "../../types";
import { defaultParameters, reconcileParameters } from "../generation/composerParameters";
import { connectNodes, GraphError, isGenerator, makeNode, orderedImages, resolveInputs, type WorkflowGraph, type WorkflowNode } from "./graph";
import { continueIteration } from "./graphComposition";
import { availablePosition, column } from "./graphLayout";

export function comparisonParameters(source: WorkflowNode, model: ImageModel) {
  const defaults = defaultParameters(model);
  return reconcileParameters({ ...defaults,
    size: source.size ?? defaults.size,
    aspectRatio: source.aspectRatio ?? defaults.aspectRatio,
    imageCount: source.imageCount ?? defaults.imageCount,
  }, model);
}

function generator(graph: WorkflowGraph, id: string) {
  const node = graph.nodes.find(item => item.id === id);
  if (!node) throw new GraphError("missingNode");
  if (!isGenerator(node.kind)) throw new GraphError("invalidTarget");
  return node;
}

function generatorCopy(source: WorkflowNode, x: number, y: number) {
  return { ...makeNode("generate", x, y), model: source.model, text: source.text,
    size: source.size, aspectRatio: source.aspectRatio, imageCount: source.imageCount,
    unavailableModel: source.unavailableModel,
    localImages: source.localImages?.map(image => ({ ...image })), inputOrder: source.inputOrder?.slice(),
  };
}

export function forkComparisonBranch(graph: WorkflowGraph, sourceId: string) {
  const source = generator(graph, sourceId);
  const position = availablePosition(graph.nodes, "generate", source.x, source.y);
  const branch = generatorCopy(source, position.x, position.y);
  const incoming = graph.edges.filter(edge => edge.target === sourceId).map(edge => ({ ...edge, target: branch.id }));
  return { graph: { ...graph, nodes: [...graph.nodes, branch], edges: [...graph.edges, ...incoming] }, branch };
}

export function createModelComparison(graph: WorkflowGraph, sourceId: string, models: ImageModel[]) {
  const source = generator(graph, sourceId);
  if (new Set(models).size !== models.length) throw new GraphError("duplicate");
  if (models.length < 2) throw new GraphError("invalidTarget");
  const comparisonId = crypto.randomUUID();
  const branches: WorkflowNode[] = [];
  let next = graph;
  for (const model of models) {
    let branch: WorkflowNode;
    if (branches.length === 0 && !source.comparisonId) {
      branch = { ...generatorCopy(source, source.x, source.y), id: source.id,
        resultOriginalPaths: source.resultOriginalPaths,
        resultPath: source.resultPath, results: source.results?.slice(), resultInputs: source.resultInputs };
    } else {
      const fork = forkComparisonBranch(next, sourceId);
      branch = fork.branch;
      next = fork.graph;
    }
    const parameters = comparisonParameters(source, model);
    branch = { ...branch, model, unavailableModel: undefined, size: parameters.size, aspectRatio: parameters.aspectRatio,
      imageCount: parameters.imageCount, comparisonId, comparisonSourceId: sourceId, comparisonQueued: true };
    next = { ...next, nodes: next.nodes.map(node => node.id === branch.id ? branch : node) };
    const inputs = resolveInputs(next, branch.id);
    branch.comparisonRequest = { ...inputs, model, parameters };
    branches.push(branch);
  }
  return { graph: next, branches, comparisonId };
}

export function continueComparisonImage(graph: WorkflowGraph, snapshotId: string, imageIndex: number) {
  const snapshot = graph.nodes.find(node => node.id === snapshotId);
  if (!snapshot) throw new GraphError("missingNode");
  if (snapshot.kind !== "reference" || !snapshot.comparisonId || snapshot.snapshotImageIndex !== imageIndex) throw new GraphError("missingImage");
  const path = snapshot.snapshotImagePath;
  if (!path) throw new GraphError("missingImage");
  const inputs = orderedImages(graph, snapshot);
  if (inputs.length === 1 && inputs[0].path === path) return continueIteration(graph, snapshotId);

  // A reusable reference can be edited after the comparison completed.
  const position = availablePosition(graph.nodes, "reference", snapshot.x + column, snapshot.y);
  const selected = { ...makeNode("reference", position.x, position.y), model: snapshot.model,
    snapshotSourceId: snapshot.snapshotSourceId, localImages: [{ id: "0", path }] };
  let next = { ...graph, nodes: [...graph.nodes, selected] };
  if (selected.snapshotSourceId && graph.nodes.some(node => node.id === selected.snapshotSourceId)) {
    next = connectNodes(next, selected.snapshotSourceId, selected.id);
  }
  return continueIteration(next, selected.id);
}
