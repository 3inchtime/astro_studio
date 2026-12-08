import { upgradeCombinedGenerators } from "./graphMigration";
import { DEFAULT_IMAGE_MODEL, findImageModel, getImageModelCatalogEntry } from "../../lib/modelCatalog";
import type { ComposerParameters } from "../generation/composerParameters";
import type { CanvasFrame, ImageModel, ImageSize } from "../../types";

export const paletteKinds = ["text", "reference", "generate", "model", "canvas"] as const;
export type NodeKind = typeof paletteKinds[number] | "textToImage" | "imageToImage";
export type FrameKind = "model" | "canvas";
export function isGenerator(kind: NodeKind) {
  return kind === "generate" || kind === "textToImage" || kind === "imageToImage";
}
export interface ImageInput {
  id: string;
  path: string;
}

export interface ComparisonRequest {
  prompt: string;
  paths: string[];
  model: ImageModel;
  parameters: ComposerParameters;
}

export interface WorkflowNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  text: string;
  path: string;
  model: ImageModel;
  unavailableModel?: string;
  resultPath?: string;
  snapshotSourceId?: string;
  snapshotRequestId?: string;
  snapshotImageIndex?: number;
  snapshotImagePath?: string;
  comparisonId?: string;
  comparisonSourceId?: string;
  comparisonRequest?: ComparisonRequest;
  comparisonQueued?: boolean;
  comparisonStatus?: "queued" | "running";
  comparisonResultRequestId?: string;
  results?: string[];
  documentId?: string;
  cameraId?: string;
  fixedFrame?: CanvasFrame;
  localImages?: ImageInput[];
  inputOrder?: string[];
  size?: ImageSize;
  aspectRatio?: string;
  imageCount?: number;
  submittedInputs?: string;
  resultInputs?: string;
  resultOriginalPaths?: string[];
  jobId?: string;
  clientRequestId?: string;
  error?: string;
}

export interface WorkflowGraph {
  version: 1;
  nodes: WorkflowNode[];
  edges: { source: string; target: string }[];
}

export type GraphErrorCode =
  | "missingNode" | "invalidTarget" | "self" | "duplicate" | "cycle"
  | "missingPrompt" | "emptyPrompt" | "missingImage" | "unavailableModel" | "unsupportedImages" | "tooManyImages";

export class GraphError extends Error {
  constructor(public readonly code: GraphErrorCode) {
    super(code);
    this.name = "GraphError";
  }
}

export function makeNode(kind: NodeKind, x: number, y: number): WorkflowNode {
  return { id: crypto.randomUUID(), kind, x, y, text: "", path: "", model: DEFAULT_IMAGE_MODEL };
}

export function initialGraph(): WorkflowGraph {
  const prompt = makeNode("text", 40, 80);
  const generator = makeNode("generate", 400, 80);
  return { version: 1, nodes: [prompt, generator], edges: [{ source: prompt.id, target: generator.id }] };
}

export function connectNodes(graph: WorkflowGraph, source: string, target: string): WorkflowGraph {
  const destination = graph.nodes.find(node => node.id === target);
  const input = graph.nodes.find(node => node.id === source);
  if (!destination || !input) throw new GraphError("missingNode");
  if (source === target) throw new GraphError("self");
  const acceptsImage = destination.kind === "canvas" || destination.kind === "imageToImage";
  const acceptsProducer = destination.kind === "reference"
    && (isGenerator(input.kind) || input.kind === "canvas" || input.kind === "model");
  if (destination.kind !== "generate" && !(acceptsImage && input.kind !== "text") && !acceptsProducer) {
    throw new GraphError("invalidTarget");
  }

  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.source === source && edge.target === target) throw new GraphError("duplicate");
    const children = outgoing.get(edge.source);
    if (children) children.push(edge.target);
    else outgoing.set(edge.source, [edge.target]);
  }

  // Adding source → target closes a cycle if target can already reach source.
  const pending = [target];
  const seen = new Set<string>();
  while (pending.length) {
    const current = pending.pop()!;
    if (current === source) throw new GraphError("cycle");
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of outgoing.get(current) ?? []) pending.push(next);
  }
  return { ...graph, edges: [...graph.edges, { source, target }] };
}

export function connectedImageSource(graph: WorkflowGraph, nodeId: string, inputId: string): string | undefined {
  return graph.edges.find(edge => edge.target === nodeId && (
    inputId === "node:" + edge.source || inputId.startsWith("node:" + edge.source + "/")
  ))?.source;
}

export function orderedImages(graph: WorkflowGraph, node: WorkflowNode): ImageInput[] {
  const byId = new Map(graph.nodes.map(item => [item.id, item]));
  const inputs = new Map<string, ImageInput>();
  for (const edge of graph.edges) {
    if (edge.target !== node.id) continue;
    const source = byId.get(edge.source);
    if (!source) throw new GraphError("missingNode");
    if (source.kind === "text" || (node.kind === "reference" && node.snapshotSourceId === source.id)) continue;
    const sourceId = "node:" + source.id;
    if (source.kind === "reference") {
      const images = orderedImages(graph, source);
      if (!images.length) inputs.set(sourceId, { id: sourceId, path: "" });
      for (const image of images) {
        const id = image.id === "local:legacy" ? sourceId : sourceId + "/" + image.id;
        inputs.set(id, { id, path: image.path });
      }
    } else {
      inputs.set(sourceId, { id: sourceId, path: source.resultPath ?? "" });
    }
  }
  if (node.kind === "reference" && node.path && !node.localImages) {
    inputs.set("local:legacy", { id: "local:legacy", path: node.path });
  }
  for (const local of node.localImages ?? []) {
    const id = "local:" + local.id;
    inputs.set(id, { id, path: local.path });
  }
  const ordered: ImageInput[] = [];
  for (const id of node.inputOrder ?? []) {
    const input = inputs.get(id);
    if (input) { ordered.push(input); inputs.delete(id); }
  }
  return [...ordered, ...inputs.values()];
}

export function resolveInputs(graph: WorkflowGraph, target: string): { prompt: string; paths: string[] } {
  const generator = graph.nodes.find(node => node.id === target);
  if (!generator) throw new GraphError("missingNode");
  if (!isGenerator(generator.kind)) throw new GraphError("invalidTarget");
  if (generator.unavailableModel) throw new GraphError("unavailableModel");
  if (generator.comparisonRequest) {
    const { prompt, paths } = generator.comparisonRequest;
    return { prompt, paths: [...paths] };
  }
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const promptNodes = graph.edges.filter(edge => edge.target === target)
    .map(edge => nodes.get(edge.source)).filter(node => node?.kind === "text");
  const prompts = [generator.text, ...promptNodes.map(node => node!.text)]
    .map(text => text.trim()).filter(Boolean);
  if (!prompts.length) throw new GraphError(generator.kind === "generate" && !promptNodes.length ? "missingPrompt" : "emptyPrompt");
  const paths = orderedImages(graph, generator).map(input => input.path);
  if (paths.some(path => !path.trim()) || (generator.kind === "imageToImage" && !paths.length)) throw new GraphError("missingImage");
  const model = getImageModelCatalogEntry(generator.model);
  if (paths.length && !model.supportsEdit) throw new GraphError("unsupportedImages");
  if (paths.length > (model.maxReferenceImages ?? 16)) throw new GraphError("tooManyImages");
  return { prompt: prompts.join("\n\n"), paths };
}

// Stored only as a change indicator; image bytes stay out of the job fingerprint.
export function inputSignature(node: WorkflowNode, inputs: ReturnType<typeof resolveInputs>) {
  const text = JSON.stringify([inputs.prompt, inputs.paths, node.model, node.size, node.aspectRatio, node.imageCount]);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return String(hash >>> 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isComparisonRequest(value: unknown): boolean {
  if (!isRecord(value) || typeof value.prompt !== "string" || typeof value.model !== "string"
    || !Array.isArray(value.paths) || !value.paths.every(path => typeof path === "string")) return false;
  const settings = value.parameters;
  return isRecord(settings) && isRecord(settings.advancedOptions)
    && Number.isInteger(settings.imageCount) && Number.isFinite(settings.outputCompression)
    && ["size", "quality", "background", "outputFormat", "moderation", "inputFidelity"].every(key => typeof settings[key] === "string")
    && ["aspectRatio", "resolution"].every(key => settings[key] === undefined || typeof settings[key] === "string");
}

function isWorkflowNode(value: unknown): value is WorkflowNode {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && value.id.trim() !== ""
    && (typeof value.kind === "string" && [...paletteKinds, "textToImage", "imageToImage"].includes(value.kind))
    && Number.isFinite(value.x) && Number.isFinite(value.y)
    && typeof value.text === "string" && typeof value.path === "string"
    && typeof value.model === "string" && findImageModel(value.model)?.id === value.model
    && (value.imageCount === undefined || Number.isInteger(value.imageCount))
    && [value.results, value.inputOrder, value.resultOriginalPaths].every(list => list === undefined || (Array.isArray(list) && list.every(id => typeof id === "string")))
    && (value.localImages === undefined || (Array.isArray(value.localImages) && value.localImages.every(item => isRecord(item) && typeof item.id === "string" && typeof item.path === "string")))
    && (value.fixedFrame === undefined || (isRecord(value.fixedFrame) && [value.fixedFrame.x, value.fixedFrame.y, value.fixedFrame.width, value.fixedFrame.height].every(Number.isFinite) && typeof value.fixedFrame.aspect === "string"))
    && (value.comparisonRequest === undefined || (typeof value.comparisonId === "string" && isComparisonRequest(value.comparisonRequest)))
    && (value.comparisonStatus === undefined || value.comparisonStatus === "queued" || value.comparisonStatus === "running")
    && (value.comparisonQueued === undefined || typeof value.comparisonQueued === "boolean")
    && (value.snapshotImageIndex === undefined || Number.isInteger(value.snapshotImageIndex))
    && ["snapshotImagePath", "comparisonId", "comparisonSourceId", "comparisonResultRequestId", "snapshotRequestId", "snapshotSourceId", "resultPath", "unavailableModel", "jobId", "clientRequestId", "error", "documentId", "size", "aspectRatio", "submittedInputs", "resultInputs", "cameraId"].every(
      key => value[key] === undefined || typeof value[key] === "string",
    );
}

function restoreCatalogModel(value: unknown): unknown {
  if (!isRecord(value) || typeof value.model !== "string" || !value.model.trim()) return value;
  const previous = typeof value.unavailableModel === "string" ? value.unavailableModel : value.model;
  const current = findImageModel(previous);
  if (current?.id === value.model && !value.unavailableModel) return value;
  return { ...value, model: current?.id ?? DEFAULT_IMAGE_MODEL, unavailableModel: current ? undefined : previous };
}

function graphKey(scope: string): string {
  return `astro-studio:nodes:v1:${scope}`;
}

export function readSavedGraph(scope: string): WorkflowGraph | null {
  const stored = localStorage.getItem(graphKey(scope));
  if (stored === null) return null;
  try {
    const data: unknown = JSON.parse(stored);
    if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) return null;
    const nodes = data.nodes.map(restoreCatalogModel);
    if (!nodes.every(isWorkflowNode) || new Set(nodes.map(node => node.id)).size !== nodes.length) return null;

    const restored = nodes.map(node => node.kind === "reference" && node.path && !node.localImages
      ? { ...node, path: "", localImages: [{ id: "legacy", path: node.path }] }
      : node);
    let graph: WorkflowGraph = { version: 1, nodes: restored, edges: [] };
    for (const edge of data.edges) {
      if (!isRecord(edge) || typeof edge.source !== "string" || typeof edge.target !== "string") return null;
      graph = connectNodes(graph, edge.source, edge.target);
    }
    return upgradeCombinedGenerators(graph);
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof GraphError) return null;
    throw error;
  }
}

export function loadGraph(scope: string): WorkflowGraph {
  return readSavedGraph(scope) ?? initialGraph();
}

export function saveGraph(scope: string, graph: WorkflowGraph): void {
  localStorage.setItem(graphKey(scope), JSON.stringify(graph));
}

export function removeGraph(scope: string): void {
  localStorage.removeItem(graphKey(scope));
}
