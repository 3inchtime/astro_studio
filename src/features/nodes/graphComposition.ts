import { availablePosition, column, layoutHeight } from "./graphLayout";
import { getImageModelCatalogEntry } from "../../lib/modelCatalog";
import { connectNodes, GraphError, makeNode, type NodeKind, type WorkflowGraph, type WorkflowNode } from "./graph";

function placeNode(graph: WorkflowGraph, kind: NodeKind, x: number, y: number) {
  const position = availablePosition(graph.nodes, kind, x, y);
  return makeNode(kind, position.x, position.y);
}

export function continueIteration(graph: WorkflowGraph, sourceId: string): WorkflowGraph {
  const source = graph.nodes.find(node => node.id === sourceId);
  if (!source) throw new GraphError("missingNode");
  if (source.kind !== "reference" && !source.resultPath) throw new GraphError("missingImage");
  const text = placeNode(graph, "text", source.x, source.y - layoutHeight.text);
  const withText = { ...graph, nodes: [...graph.nodes, text] };
  const generator = placeNode(withText, "generate", source.x + column, source.y);
  if (getImageModelCatalogEntry(source.model).supportsEdit) generator.model = source.model;
  const withGenerator = { ...withText, nodes: [...withText.nodes, generator] };
  return connectNodes(connectNodes(withGenerator, sourceId, generator.id), text.id, generator.id);
}

function addSnapshot(graph: WorkflowGraph, source: WorkflowNode, paths: string[], requestId?: string, imageIndex?: number) {
  const reference = placeNode(graph, "reference", source.x + column, source.y);
  reference.model = source.comparisonRequest?.model ?? source.model;
  reference.comparisonId = source.comparisonId;
  if (imageIndex !== undefined) {
    reference.snapshotImageIndex = imageIndex;
    reference.snapshotImagePath = paths[0];
  }
  reference.snapshotSourceId = source.id;
  reference.snapshotRequestId = requestId;
  if (requestId) {
    reference.results = [...paths];
    reference.resultOriginalPaths = source.resultOriginalPaths ?? source.comparisonRequest?.paths;
  }
  reference.localImages = paths.map((path, index) => ({ id: String(index), path }));
  const next = connectNodes({ ...graph, nodes: [...graph.nodes, reference] }, source.id, reference.id);
  return { graph: next, reference };
}

export function publishFrameBranch(graph: WorkflowGraph, source: WorkflowNode, path: string) {
  const previous = graph.nodes.find(node => node.kind === "reference" && node.snapshotSourceId === source.id && !node.snapshotRequestId);
  if (!previous) {
    const snapshot = addSnapshot(graph, source, [path]);
    return continueIteration(snapshot.graph, snapshot.reference.id);
  }
  const images = previous.localImages ?? [];
  const localImages = images.some(image => image.id === "0")
    ? images.map(image => image.id === "0" ? { ...image, path } : image)
    : [{ id: "0", path }, ...images];
  return { ...graph, nodes: graph.nodes.map(node => node.id === previous.id ? { ...node, localImages } : node) };
}

export function appendGenerationOutput(graph: WorkflowGraph, source: WorkflowNode, paths: string[], requestId: string) {
  if (graph.nodes.some(node => node.kind === "reference" && node.snapshotSourceId === source.id && node.snapshotRequestId === requestId)) return graph;
  if (source.comparisonId) {
    return paths.reduce((current, path, index) => addSnapshot(current, source, [path], requestId, index).graph, graph);
  }
  return addSnapshot(graph, source, paths, requestId).graph;
}
