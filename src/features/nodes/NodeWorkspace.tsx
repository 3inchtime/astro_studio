import type { Viewport } from "@xyflow/react";
import { lazy, Suspense, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "../../app/routes/contracts";
import { useLayoutContext } from "../../components/layout/AppLayout";
import { enqueueGeneration, hasTauriRuntime, importCanvasAsset, onGenerationJob, pickSourceImages } from "../../lib/api";
import { generationErrorMessage } from "../../lib/generationMessages";
import { buildEditParams, buildGenerationParams } from "../../lib/generationRequests";
import { defaultParameters } from "../generation/composerParameters";
import { GraphError, initialGraph, inputSignature, isGenerator, loadGraph, orderedImages, resolveInputs, saveGraph, type WorkflowGraph, type WorkflowNode } from "./graph";
import { awaitingReceipt, graphChangeListeners, reconcileNodeJob, updateNodeJob, type GraphChange, type NodeJob } from "./nodeJobs";
import { persistNodeImage } from "./browserImages";
import NodeCanvas from "./NodeCanvas";

const ModelLibrary = lazy(() => import("../../pages/ModelingPage").then(module => ({ default: module.ModelLibrary })));

interface WorkspaceProps {
  viewportRef?: RefObject<Viewport | null>;
  scope: string;
  activeProjectId: string | null;
  activeConversationId: string | null;
}

function JobTracker({ scope, project, conversation, nodeId, requestId, jobId, onStorageFailure }: NodeJob & {
  jobId?: string;
  onStorageFailure: () => void;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    let active = true;
    let reading = false;
    let recheck = false;
    let timer: ReturnType<typeof setTimeout>;
    const job = { scope, project, conversation, nodeId, requestId };
    async function check() {
      if (!active) return;
      clearTimeout(timer);
      if (reading) {
        recheck = true;
        return;
      }
      reading = true;
      do {
        recheck = false;
        try {
          await reconcileNodeJob(job, jobId, t, () => active);
        } catch {
          if (active) {
            try { updateNodeJob(job, { error: t("nodes.errors.uncertain") }); }
            catch { onStorageFailure(); }
          }
        }
      } while (active && recheck);
      reading = false;
      if (active) timer = setTimeout(check, 2500);
    }

    const subscription = onGenerationJob(event => {
      if (event.client_request_id !== requestId || (jobId && event.job_id !== jobId)) return;
      if (event.status !== "queued" && event.status !== "running") void check();
    });
    // Read after registration to cover events committed before the listener was ready.
    // Poll independently if registration is slow or the desktop event bridge is unavailable.
    timer = setTimeout(check, 2500);
    void subscription.then(check, check);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus", check);
      void subscription.then(release => release()).catch(() => {});
    };
  }, [scope, project, conversation, nodeId, requestId, jobId, t, onStorageFailure]);
  return null;
}

export default function NodeWorkspace({ viewportRef, scope, activeProjectId: project, activeConversationId: conversation }: WorkspaceProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setActiveConversationId, refreshConversations } = useLayoutContext();
  const [initial] = useState(() => {
    try { return { graph: loadGraph(scope), failed: false }; }
    catch { return { graph: initialGraph(), failed: true }; }
  });
  const [graph, setGraph] = useState(initial.graph);
  const [invalidTargets, setInvalidTargets] = useState<ReadonlySet<string>>(() => new Set());
  const [storageFailed, setStorageFailed] = useState(initial.failed);
  const [modelTarget, setModelTarget] = useState<{ scope: string; nodeId: string } | null>(null);
  const modelDialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (modelTarget) modelDialog.current?.showModal();
  }, [modelTarget]);
  const liveGraph = useRef(graph);
  const mounted = useRef(false);
  const picking = useRef(new Set<string>());
  const onStorageFailure = useCallback(() => setStorageFailed(true), []);

  useLayoutEffect(() => {
    mounted.current = true;
    function receive(change: GraphChange) {
      if (change.scope !== scope && change.destination !== scope) return;
      liveGraph.current = change.graph;
      setGraph(change.graph);
      setStorageFailed(false);
      if (change.scope === scope && change.destination !== scope && change.conversation) {
        setActiveConversationId(change.conversation);
        if (project) navigate(ROUTES.projectChat(project, change.conversation), { replace: true });
        else navigate(ROUTES.generate, { replace: true, state: { activateConversationId: change.conversation } });
      }
    }
    graphChangeListeners.add(receive);
    return () => { mounted.current = false; graphChangeListeners.delete(receive); };
  }, [scope, project, navigate, setActiveConversationId]);

  function changeGraph(next: WorkflowGraph) {
    try {
      saveGraph(scope, next);
      liveGraph.current = next;
      setGraph(next);
      setStorageFailed(false);
      return true;
    } catch {
      onStorageFailure();
      return false;
    }
  }

  function patchNode(id: string, patch: Partial<WorkflowNode>) {
    const current = liveGraph.current;
    return changeGraph({ ...current, nodes: current.nodes.map(n => n.id === id ? { ...n, ...patch } : n) });
  }

  function detach(id: string) {
    const node = liveGraph.current.nodes.find(n => n.id === id);
    if (node?.clientRequestId && node.error && patchNode(id, { clientRequestId: undefined, jobId: undefined, error: undefined })) {
      awaitingReceipt.delete(node.clientRequestId);
    }
  }

  async function pick(id: string) {
    if (picking.current.has(id)) return;
    picking.current.add(id);
    try {
      const paths = await pickSourceImages();
      const node = liveGraph.current.nodes.find(item => item.id === id);
      if (!mounted.current || !paths.length || !node) return;
      const saved = await Promise.all(paths.map(async path =>
        hasTauriRuntime() ? (await importCanvasAsset(path)).file_path : persistNodeImage(path)));
      if (!mounted.current) return;
      const graph = liveGraph.current;
      const current = graph.nodes.find(item => item.id === id);
      if (!current || current.clientRequestId) return;
      const added = saved.map(path => ({ id: crypto.randomUUID(), path }));
      patchNode(id, {
        localImages: [...(current.localImages ?? []), ...added],
        inputOrder: [...orderedImages(graph, current).map(input => input.id), ...added.map(input => "local:" + input.id)],
        error: undefined,
      });
    } catch (error) {
      if (mounted.current) patchNode(id, { error: generationErrorMessage(error) || t("nodes.errors.pickFailed") });
    } finally {
      picking.current.delete(id);
    }
  }

  function editFrame(node: WorkflowNode) {
    if (!changeGraph(liveGraph.current)) return;
    if (node.kind === "model") {
      setModelTarget({ scope, nodeId: node.id });
      return;
    }
    const search = new URLSearchParams({ nodeScope: scope, nodeId: node.id });
    if (node.documentId) search.set("document", node.documentId);
    if (project) search.set("project", project);
    navigate(ROUTES.canvas + "?" + search.toString());
  }

  function closeModel() {
    try {
      const saved = loadGraph(scope);
      liveGraph.current = saved;
      setGraph(saved);
    } catch { onStorageFailure(); }
    modelDialog.current?.close();
    setModelTarget(null);
  }

  async function run(id: string) {
    const current = liveGraph.current;
    const node = current.nodes.find(n => n.id === id);
    if (!node || !isGenerator(node.kind) || node.clientRequestId || (!conversation && current.nodes.some(n => n.clientRequestId))) return;
    let inputs;
    try { inputs = resolveInputs(current, id); }
    catch (error) {
      if (!(error instanceof GraphError)) throw error;
      setInvalidTargets(previous => new Set(previous).add(id));
      return;
    }
    if (invalidTargets.has(id)) setInvalidTargets(previous => {
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
    if (!hasTauriRuntime()) {
      patchNode(id, { error: t("nodes.errors.desktopOnly") });
      return;
    }

    const requestId = crypto.randomUUID();
    const request = {
      ...defaultParameters(node.model),
      ...(node.aspectRatio && { aspectRatio: node.aspectRatio }),
      ...(node.size && { size: node.size }),
      ...(node.imageCount && { imageCount: node.imageCount }),
      prompt: inputs.prompt, model: node.model, clientRequestId: requestId,
      projectId: project, conversationId: conversation,
      editSources: inputs.paths.map(path => ({ id: path, label: path, path })),
    };
    const params = inputs.paths.length ? buildEditParams(request) : buildGenerationParams(request);
    const job = { scope, project, conversation, nodeId: id, requestId };
    if (!patchNode(id, { submittedInputs: inputSignature(node, inputs), clientRequestId: requestId, jobId: undefined, error: undefined })) return;
    awaitingReceipt.set(requestId, Date.now());
    try {
      const receipt = await enqueueGeneration(params);
      try { updateNodeJob(job, { jobId: receipt.job_id, error: undefined }, receipt.conversation_id); }
      catch { if (mounted.current) onStorageFailure(); }
      refreshConversations();
    } catch (error) {
      const kind = error && typeof error === "object" && "kind" in error ? error.kind : undefined;
      const providerMissing = kind === "ApiKeyNotSet" || kind === "ProviderProfileNotFound" || kind === "CredentialUnavailable";
      const rejected = providerMissing || kind === "Validation";
      try {
        updateNodeJob(job, {
          clientRequestId: rejected ? undefined : requestId,
          error: providerMissing ? t("nodes.errors.providerSetup") : rejected
            ? generationErrorMessage(error) || t("nodes.errors.generationFailed") : t("nodes.errors.uncertain"),
        });
      } catch { if (mounted.current) onStorageFailure(); }
    } finally { awaitingReceipt.delete(requestId); }
  }

  // Derive validation from the current connections. Only job and provider errors belong in the saved graph.
  const inputErrors = new Map<string, string>();
  for (const node of graph.nodes) {
    if (!invalidTargets.has(node.id)) continue;
    try { resolveInputs(graph, node.id); }
    catch (error) {
      if (!(error instanceof GraphError)) throw error;
      inputErrors.set(node.id, t(`nodes.errors.${error.code}`));
    }
  }
  const pending = graph.nodes.filter(n => n.clientRequestId);
  const busyIds = new Set((!conversation && pending.length ? graph.nodes.filter(n => isGenerator(n.kind) || n.kind === "canvas" || n.kind === "model") : pending).map(n => n.id));
  return <div className="relative flex min-h-0 flex-1 flex-col">
    {storageFailed && <p role="alert" className="px-4 py-2 text-sm text-error">{t("nodes.errors.saveFailed")}</p>}
    <NodeCanvas viewportRef={viewportRef} inputErrors={inputErrors} graph={graph} busyIds={busyIds} onChange={changeGraph} onRun={run} onPick={pick} onEditFrame={editFrame} onDetach={detach} />
    {modelTarget && <dialog ref={modelDialog} className="workflow-model-dialog" aria-label={t("nav.modeling")}
      onCancel={event => { event.preventDefault(); closeModel(); }}>
      <Suspense fallback={<button type="button" onClick={closeModel}>{t("nodes.close")}</button>}>
        <ModelLibrary target={modelTarget} projectId={project} onClose={closeModel} dialog />
      </Suspense>
    </dialog>}
    {pending.map(n => <JobTracker key={n.clientRequestId} scope={scope} project={project} conversation={conversation}
      nodeId={n.id} requestId={n.clientRequestId!} jobId={n.jobId} onStorageFailure={onStorageFailure} />)}
  </div>;
}
