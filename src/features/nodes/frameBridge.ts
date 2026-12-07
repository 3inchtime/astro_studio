import type { CanvasFrame } from "../../types";
import { GraphError, orderedImages, readSavedGraph, saveGraph, type FrameKind, type WorkflowNode } from "./graph";
import { publishFrameBranch } from "./graphComposition";

export interface FrameTarget { scope: string; nodeId: string }

export function readFrameTarget(search: string): FrameTarget | null {
  const query = new URLSearchParams(search);
  const scope = query.get("nodeScope");
  const nodeId = query.get("nodeId");
  return scope && nodeId ? { scope, nodeId } : null;
}

function findFrameNode(target: FrameTarget, kind: FrameKind) {
  const graph = readSavedGraph(target.scope);
  const node = graph?.nodes.find(item => item.id === target.nodeId && item.kind === kind);
  return graph && node ? { graph, node } : null;
}

export function readFrameDocument(target: FrameTarget, kind: FrameKind) {
  const item = findFrameNode(target, kind);
  return item ? { documentId: item.node.documentId, cameraId: item.node.cameraId, fixedFrame: item.node.fixedFrame } : null;
}

function patchFrameNode(target: FrameTarget, kind: FrameKind, patch: (node: WorkflowNode) => Partial<WorkflowNode>) {
  const item = findFrameNode(target, kind);
  if (!item) throw new GraphError("missingNode");
  const changes = patch(item.node);
  saveGraph(target.scope, { ...item.graph, nodes: item.graph.nodes.map(node => node === item.node ? { ...node, ...changes } : node) });
}

export function bindFrameDocument(target: FrameTarget, kind: FrameKind, documentId: string) {
  patchFrameNode(target, kind, node => node.documentId === documentId ? {} : { documentId, fixedFrame: undefined, cameraId: undefined });
}

export function publishNodeFrame(target: FrameTarget, kind: "canvas", documentId: string, path: string, frame?: CanvasFrame): void;
export function publishNodeFrame(target: FrameTarget, kind: "model", documentId: string, path: string, cameraId?: string): void;
export function publishNodeFrame(target: FrameTarget, kind: FrameKind, documentId: string, path: string, frame?: CanvasFrame | string) {
  const item = findFrameNode(target, kind);
  if (!item) throw new GraphError("missingNode");
  if (!documentId || item.node.documentId !== documentId) throw new GraphError("invalidTarget");
  if (!path) throw new GraphError("missingImage");
  const updated = {
    ...item.node, resultPath: path, fixedFrame: typeof frame === "object" ? frame : undefined,
    cameraId: typeof frame === "string" ? frame : undefined, error: undefined,
  };
  const graph = { ...item.graph, nodes: item.graph.nodes.map(node => node === item.node ? updated : node) };
  saveGraph(target.scope, publishFrameBranch(graph, updated, path));
}

export function readFrameInputs(target: FrameTarget) {
  const item = findFrameNode(target, "canvas");
  if (!item) throw new GraphError("missingNode");
  return orderedImages(item.graph, item.node).map(input => ({ id: input.id.slice("node:".length), path: input.path }));
}
