import type { GenerationJobStatus } from "../generation/commands";
import type { TFunction } from "i18next";
import { getGenerationJob, listGenerationJobs, waitGenerationResult } from "../../lib/api";
import { getGenerationRecipeForRequest } from "../../lib/recipeApi";
import { conversationDraftKey } from "../../lib/providerSettingsDraft";
import { connectNodes, GraphError, readSavedGraph, removeGraph, saveGraph, type WorkflowGraph, type WorkflowNode } from "./graph";
import { appendGenerationOutput } from "./graphComposition";

export interface NodeJob {
  scope: string;
  project: string | null;
  conversation: string | null;
  nodeId: string;
  requestId: string;
}

export interface GraphChange {
  scope: string;
  destination: string;
  conversation: string | null;
  graph: WorkflowGraph;
}

// A receipt can arrive after switching to the composer, another chat, or a new mount.
export const graphChangeListeners = new Set<(change: GraphChange) => void>();
export const awaitingReceipt = new Map<string, number>();

function mergeAssignedDraft(source: WorkflowGraph, assigned: WorkflowGraph): WorkflowGraph {
  // Keep edits saved in the assigned chat, including moves of a shared node.
  const nodes = new Map(source.nodes.map(node => [node.id, node]));
  for (const node of assigned.nodes) nodes.set(node.id, node);
  let merged = { ...assigned, nodes: Array.from(nodes.values()) };
  const assignedIds = new Set(assigned.nodes.map(node => node.id));
  for (const edge of source.edges) {
    // Shared nodes already have the user's chosen connections, including intentional disconnections.
    if (assignedIds.has(edge.source) && assignedIds.has(edge.target)) continue;
    try {
      merged = connectNodes(merged, edge.source, edge.target);
    } catch (error) {
      // An older path via a source-only node can conflict with a newer path in the assigned chat.
      if (!(error instanceof GraphError) || error.code !== "cycle") throw error;
    }
  }
  return merged;
}

export function updateNodeJob(job: NodeJob, patch: Partial<WorkflowNode>, conversation = job.conversation, status?: GenerationJobStatus) {
  let graph = readSavedGraph(job.scope);
  if (!graph) return;
  const node = graph.nodes.find(n => n.id === job.nodeId && n.clientRequestId === job.requestId);
  if (!node) return;
  if (node.comparisonRequest) {
    if (status === "running" || (status === "queued" && node.comparisonStatus !== "running")) {
      patch = { ...patch, comparisonStatus: status };
    }
    if ("clientRequestId" in patch && !patch.clientRequestId) patch = { ...patch, comparisonStatus: undefined };
  }
  const destination = conversation === job.conversation ? job.scope : conversationDraftKey(job.project, conversation);
  if (destination === job.scope) {
    if ((Object.keys(patch) as (keyof WorkflowNode)[]).every(key => node[key] === patch[key])) return;
  } else {
    const assigned = readSavedGraph(destination);
    if (assigned) graph = mergeAssignedDraft(graph, assigned);
  }
  if (node.comparisonId && patch.resultPath && patch.results?.length && patch.clientRequestId === undefined) {
    patch = { ...patch, comparisonResultRequestId: job.requestId };
  }
  const comparison = node.comparisonRequest && {
    comparisonRequest: node.comparisonRequest, comparisonId: node.comparisonId,
    comparisonSourceId: node.comparisonSourceId, comparisonQueued: node.comparisonQueued, comparisonStatus: node.comparisonStatus,
    submittedInputs: node.submittedInputs,
  };
  graph.nodes = graph.nodes.map(n => n.id === node.id ? { ...n, ...comparison, clientRequestId: job.requestId, ...patch } : n);
  if (patch.clientRequestId === undefined && patch.resultPath && patch.results?.length) {
    graph = appendGenerationOutput(graph, { ...node, resultOriginalPaths: patch.resultOriginalPaths }, patch.results, job.requestId);
  }
  saveGraph(destination, graph);
  if (destination !== job.scope) removeGraph(job.scope);
  for (const notify of graphChangeListeners) notify({ scope: job.scope, destination, conversation, graph });
}

export async function reconcileNodeJob(job: NodeJob, jobId: string | undefined, t: TFunction, active: () => boolean) {
  let record;
  if (jobId) {
    record = await getGenerationJob(jobId);
  } else {
    const recipe = await getGenerationRecipeForRequest(job.requestId);
    if (recipe && active()) {
      const page = await listGenerationJobs({ generation_id: recipe.generation_id, limit: 1 });
      record = page.items[0];
    }
  }
  if (!active()) return;
  const submittedAt = awaitingReceipt.get(job.requestId);
  if (!record && submittedAt !== undefined && Date.now() - submittedAt < 15_000) return;
  if (!record || record.client_request_id !== job.requestId || record.request.project_id !== (job.project ?? "default")
    || (job.conversation && record.request.conversation_id !== job.conversation)) {
    updateNodeJob(job, { error: t("nodes.errors.uncertain") });
    return;
  }
  if (!jobId || !job.conversation) {
    updateNodeJob(job, { jobId: record.id, error: undefined }, record.request.conversation_id, record.status);
    return;
  }
  if (record.status === "queued" || record.status === "running") {
    updateNodeJob(job, { error: undefined }, job.conversation, record.status);
    return;
  }
  if (record.error_code === "provider_outcome_unknown") {
    updateNodeJob(job, { error: t("nodes.errors.uncertain") });
    return;
  }
  const done = { jobId: undefined, clientRequestId: undefined };
  if (record.status === "completed") {
    const result = await waitGenerationResult(record.id);
    if (!active()) return;
    const paths = result.images.map(image => image.file_path).filter(Boolean);
    const path = paths[0];
    const node = readSavedGraph(job.scope)?.nodes.find(item => item.clientRequestId === job.requestId);
    updateNodeJob(job, path ? { ...done, resultPath: path, results: paths, resultInputs: node?.submittedInputs, resultOriginalPaths: record.request.source_image_paths, submittedInputs: undefined, error: undefined } : { ...done, error: t("nodes.errors.noImage") });
  } else {
    const providerMissing = ["provider_configuration_invalid", "provider_profile_missing"].includes(record.error_code ?? "");
    updateNodeJob(job, { ...done, error: providerMissing ? t("nodes.errors.providerSetup") : record.error_message || t("nodes.errors.generationFailed") });
  }
}
