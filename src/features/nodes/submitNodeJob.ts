import type { TFunction } from "i18next";
import { enqueueGeneration, getModelProviderProfiles, hasTauriRuntime } from "../../lib/api";
import { isConfiguredImageProfile } from "../../lib/useConfiguredImageModels";
import { findImageModel } from "../../lib/modelCatalog";
import { generationErrorMessage } from "../../lib/generationMessages";
import { buildEditParams, buildGenerationParams } from "../../lib/generationRequests";
import { conversationDraftKey } from "../../lib/providerSettingsDraft";
import { defaultParameters } from "../generation/composerParameters";
import { inputSignature, readSavedGraph, saveGraph, type WorkflowNode } from "./graph";
import { awaitingReceipt, graphChangeListeners, updateNodeJob, type NodeJob } from "./nodeJobs";

interface DispatchContext {
  scope: string;
  conversation: string | null;
  project: string | null;
  t: TFunction;
  refreshConversations: () => void;
  onStorageFailure: () => void;
}

export async function submitNodeJob(context: DispatchContext, job: NodeJob, node: WorkflowNode, inputs: { prompt: string; paths: string[] }) {
  const { t, project, conversation } = context;
  const frozen = node.comparisonRequest;
  const model = frozen?.model ?? node.model;
  awaitingReceipt.set(job.requestId, Date.now());
  let providerProfileId: string | undefined;
  try {
    if (findImageModel(model)?.id === model) {
      const state = await getModelProviderProfiles(model);
      const profile = state.profiles.find(profile => profile.id === state.active_provider_id);
      if (profile && isConfiguredImageProfile(model, profile, inputs.paths.length > 0)) providerProfileId = profile.id;
    }
  } catch {
    // No request has been sent if the saved configuration cannot be read.
  }
  if (!providerProfileId) {
    awaitingReceipt.delete(job.requestId);
    updateNodeJob(job, { clientRequestId: undefined, error: t("nodes.errors.providerSetup") });
    return context;
  }
  const request = {
    ...(frozen?.parameters ?? {
      ...defaultParameters(model),
      ...(node.aspectRatio && { aspectRatio: node.aspectRatio }),
      ...(node.size && { size: node.size }),
      ...(node.imageCount && { imageCount: node.imageCount }),
    }),
    prompt: inputs.prompt, model, providerProfileId, clientRequestId: job.requestId,
    projectId: project, conversationId: conversation,
    editSources: inputs.paths.map(path => ({ id: path, label: path, path })),
  };
  const params = inputs.paths.length ? buildEditParams(request) : buildGenerationParams(request);
  const saved = readSavedGraph(job.scope);
  if (!saved?.nodes.some(item => item.id === job.nodeId && item.clientRequestId === job.requestId)) {
    awaitingReceipt.delete(job.requestId);
    return context;
  }
  let receipt;
  try {
    receipt = await enqueueGeneration(params);
  } catch (error) {
    const kind = error && typeof error === "object" && "kind" in error ? error.kind : undefined;
    const providerMissing = kind === "ApiKeyNotSet" || kind === "ProviderProfileNotFound" || kind === "CredentialUnavailable";
    const rejected = providerMissing || kind === "Validation";
    updateNodeJob(job, {
      clientRequestId: rejected ? undefined : job.requestId,
      error: providerMissing ? t("nodes.errors.providerSetup") : rejected
        ? generationErrorMessage(error) || t("nodes.errors.generationFailed") : t("nodes.errors.uncertain"),
    });
    return context;
  } finally { awaitingReceipt.delete(job.requestId); }
  updateNodeJob(job, { jobId: receipt.job_id, error: undefined }, receipt.conversation_id, receipt.status);
  context.refreshConversations();
  return { ...context, conversation: receipt.conversation_id, scope: conversationDraftKey(project, receipt.conversation_id) };
}

// Claim before IPC. Concurrent continuations and reopened views read the same persisted queue.
export function dispatchComparison(context: DispatchContext) {
  try {
    if (!hasTauriRuntime()) return;
    const { scope, conversation, project } = context;
    const graph = readSavedGraph(scope);
    if (!graph || (!conversation && graph.nodes.some(node => node.clientRequestId))) return;
    const node = graph.nodes.find(node => node.comparisonQueued && node.comparisonRequest && !node.clientRequestId);
    if (!node?.comparisonRequest) return;
    const requestId = crypto.randomUUID();
    const job = { scope, conversation, project, nodeId: node.id, requestId };
    const claimed = { ...node, comparisonQueued: undefined, comparisonStatus: undefined, clientRequestId: requestId, jobId: undefined,
      submittedInputs: inputSignature(node, node.comparisonRequest), error: undefined };
    const next = { ...graph, nodes: graph.nodes.map(item => item.id === node.id ? claimed : item) };
    saveGraph(scope, next);
    for (const notify of graphChangeListeners) notify({ scope, destination: scope, conversation, graph: next });
    void submitNodeJob(context, job, claimed, node.comparisonRequest)
      .then(dispatchComparison).catch(context.onStorageFailure);
    if (conversation) dispatchComparison(context);
  } catch { context.onStorageFailure(); }
}
