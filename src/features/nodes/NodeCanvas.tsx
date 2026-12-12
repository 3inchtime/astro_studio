import { IconButton } from "../../components/common/IconButton";
import {
  Background, BackgroundVariant, Panel, ReactFlow, ReactFlowProvider, useReactFlow,
  type Connection, type Edge, type NodeChange, type Viewport, type XYPosition,
} from "@xyflow/react";
import { Unplug, X } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { connectedImageSource, connectNodes, GraphError, inputSignature, isGenerator, makeNode, orderedImages, resolveInputs, type NodeKind, type WorkflowGraph, type WorkflowNode } from "./graph";
import { useConfiguredImageModels } from "../../lib/useConfiguredImageModels";
import { getImageModelCatalogEntry } from "../../lib/modelCatalog";
import type { ImageModel } from "../../types";
import { ComparisonResultsDialog, ComparisonSetupDialog, type ComparisonRun } from "./ComparisonDialogs";
import { comparisonParameters, continueComparisonImage } from "./graphComparison";
import { continueIteration } from "./graphComposition";
import NodeImagePreview from "./NodeImagePreview";
import WorkflowCard, { type CardNode, type Port } from "./WorkflowCard";
import NodeToolbar, { fitOptions } from "./NodeToolbar";
import "@xyflow/react/dist/style.css";
import "./nodes.css";

type Props = {
  viewportRef?: RefObject<Viewport | null>;
  missingPrompts?: ReadonlySet<string>;
  inputErrors?: ReadonlyMap<string, string>;
  graph: WorkflowGraph;
  onChange: (graph: WorkflowGraph) => boolean | void;
  onEditFrame?: (node: WorkflowNode) => void;
  onRun: (id: string) => void;
  onCompareRun?: (id: string, models: ImageModel[]) => string | undefined;
  onCompareRetry?: (id: string) => void;
  onPick: (id: string) => void;
  onDetach?: (id: string) => void;
  busyIds: ReadonlySet<string>;
};

type Layout = Pick<CardNode, "measured" | "selected"> & { position?: XYPosition };
const nodeTypes = { workflow: WorkflowCard };
const edgeId = (edge: Pick<Edge, "source" | "target">) => JSON.stringify([edge.source, edge.target]);

// The first native receipt can remount the canvas in the newly assigned conversation.
let openComparison: string | null = null;

function Canvas({ missingPrompts, viewportRef, inputErrors, graph, onChange, onRun, onPick, onEditFrame, onDetach, onCompareRun, onCompareRetry, busyIds }: Props) {
  const { t } = useTranslation();
  const { screenToFlowPosition, getZoom, setCenter, fitView } = useReactFlow();
  const [initialViewport] = useState(() => viewportRef?.current ?? undefined);
  const container = useRef<HTMLDivElement>(null);
  const current = useRef(graph);
  current.current = graph;
  const [layout, setLayout] = useState<Record<string, Layout>>({});
  const undoButton = useRef<HTMLButtonElement>(null);
  const [removed, setRemoved] = useState<{
    node: WorkflowNode;
    index: number;
    links: { edge: WorkflowGraph["edges"][number]; index: number }[];
  } | null>(null);
  const undoAvailable = removed !== null && removed.links.every(({ edge }) =>
    !busyIds.has(edge.source) && !busyIds.has(edge.target));
  const nodeToFocus = useRef<string | null>(null);
  const fitAfterAdd = useRef<string | null>(null);
  const previousNodes = useRef(graph.nodes);
  useEffect(() => {
    const previous = previousNodes.current;
    previousNodes.current = graph.nodes;
    if (previous.length >= graph.nodes.length) return;
    const known = new Set(previous.map(node => node.id));
    const added = graph.nodes.filter(node => !known.has(node.id));
    const frameId = added.find(node =>
      node.kind === "reference" && node.snapshotSourceId && !node.snapshotRequestId,
    )?.snapshotSourceId;
    if (!frameId || !added.some(node => isGenerator(node.kind))) return;
    // A newly published frame adds a prompt and generator outside the old
    // viewport. Replacing its preview leaves the user's pan and zoom alone.
    nodeToFocus.current = added.find(node => node.kind === "text")?.id ?? null;
    const nodes = [frameId, ...added.map(node => node.id)].map(id => ({ id }));
    void fitView({ ...fitOptions, nodes, duration: 0 });
  }, [graph.nodes, fitView]);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [pending, setPending] = useState<Port | null>(null);
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<{ nodeId: string; path: string } | null>(null);
  const [setupId, setSetupId] = useState<string | null>(null);
  const [comparisonId, setComparisonId] = useState(() =>
    graph.nodes.some(node => node.comparisonId === openComparison) ? openComparison : null);
  const setupNode = setupId ? graph.nodes.find(node => node.id === setupId) : undefined;
  const generationModels = useConfiguredImageModels(false);
  const editingModels = useConfiguredImageModels(true);
  const referenceCount = setupNode ? orderedImages(graph, setupNode).length : 0;
  const comparisonModels = referenceCount || setupNode?.kind === "imageToImage" ? editingModels : generationModels;
  function viewComparison(id: string | null) {
    openComparison = id;
    setComparisonId(id);
  }
  const runs = new Map<string, ComparisonRun>();
  const outputs = new Map<string, WorkflowNode[]>();
  if (comparisonId) {
    for (const node of graph.nodes) {
      if (node.comparisonId !== comparisonId || !node.comparisonRequest) continue;
      runs.set(node.id, {
        retryDisabled: !(node.comparisonRequest.paths.length ? editingModels : generationModels).models.some(option => option.model === node.comparisonRequest!.model),
        id: node.id, model: node.comparisonRequest.model, images: [], error: node.error, hasOriginal: node.comparisonRequest.paths.length > 0,
        status: node.error ? (node.clientRequestId ? "uncertain" : "failed")
          : node.comparisonResultRequestId ? "completed" : node.comparisonStatus ?? "queued",
      });
    }
    for (const ref of graph.nodes) {
      if (ref.comparisonId !== comparisonId || !ref.snapshotSourceId || !ref.snapshotImagePath) continue;
      const id = ref.snapshotSourceId;
      // Generated references remain usable even after their generator is removed.
      const run = runs.get(id) ?? { id, model: ref.model, hasOriginal: Boolean(ref.resultOriginalPaths?.length), status: "completed" as const, images: [] };
      runs.set(id, run);
      run.images.push(ref.snapshotImagePath);
      const refs = outputs.get(id) ?? [];
      refs.push(ref);
      outputs.set(id, refs);
    }
  }

  function commit(next: WorkflowGraph) {
    if (onChange(next) === false) return false;
    current.current = next;
    return true;
  }

  function update(id: string, edit: Partial<WorkflowNode>) {
    if (busyIds.has(id)) return;
    const next = current.current;
    commit({ ...next, nodes: next.nodes.map(node => node.id === id ? { ...node, ...edit } : node) });
  }

  const protectedNodes = new Set(busyIds);
  if (busyIds.size) {
    for (const { source, target } of graph.edges) {
      if (busyIds.has(target)) protectedNodes.add(source);
      if (busyIds.has(source)) protectedNodes.add(target);
    }
  }

  function remove(id: string) {
    if (protectedNodes.has(id)) return;
    const next = current.current;
    const index = next.nodes.findIndex(node => node.id === id);
    if (index === -1) return;
    const links = next.edges.flatMap((edge, index) => edge.source === id || edge.target === id ? [{ edge, index }] : []);
    if (!commit({ ...next, nodes: next.nodes.filter(node => node.id !== id),
      edges: next.edges.filter(edge => edge.source !== id && edge.target !== id) })) return;
    setRemoved({ node: next.nodes[index], index, links });
    if (pending?.id === id) setPending(null);
    setLayout(previous => {
      const clean = { ...previous };
      delete clean[id];
      return clean;
    });
  }

  useEffect(() => {
    if (removed) undoButton.current?.focus({ preventScroll: true });
  }, [removed]);

  function undoRemoval() {
    if (!removed || !undoAvailable) return;
    const next = current.current;
    if (next.nodes.some(node => node.id === removed.node.id)) return;
    const nodes = [...next.nodes];
    nodes.splice(removed.index, 0, removed.node);
    // Topology edits retire this undo. Keep newer text, positions and completed jobs.
    const edges = [...next.edges];
    for (const { edge, index } of removed.links) edges.splice(index, 0, edge);
    if (!commit({ ...next, nodes, edges })) return;
    setRemoved(null);
    selectNewNode(removed.node);
  }

  function disconnect(id: string) {
    const next = current.current;
    const edge = next.edges.find(edge => edgeId(edge) === id);
    if (!edge || busyIds.has(edge.source) || busyIds.has(edge.target)) return;
    if (!commit({ ...next, edges: next.edges.filter(other => other !== edge) })) return;
    setRemoved(null);
    setSelectedEdge(previous => previous === id ? null : previous);
  }

  function connect({ source, target }: Pick<Connection, "source" | "target">) {
    setPending(null);
    if (busyIds.has(source) || busyIds.has(target)) return;
    try {
      const previous = current.current;
      const next = connectNodes(previous, source, target);
      const destination = previous.nodes.find(node => node.id === target);
      if (destination?.kind === "imageToImage" || destination?.kind === "reference") {
        const existing = orderedImages(previous, destination).map(image => image.id);
        const existingIds = new Set(existing);
        const added = orderedImages(next, destination).map(image => image.id).filter(id => !existingIds.has(id));
        next.nodes = next.nodes.map(node => node === destination ? { ...node, inputOrder: [...existing, ...added] } : node);
      }
      if (!commit(next)) return;
      setRemoved(null);
      setNotice("");
    } catch (error) {
      if (!(error instanceof GraphError)) throw error;
      setNotice(t(`nodes.errors.${error.code}`));
    }
  }

  function selectPort(port: Port) {
    setNotice("");
    if (!pending || pending.type === port.type) {
      setPending(pending?.id === port.id && pending.type === port.type ? null : port);
      return;
    }
    connect(port.type === "source" ? { source: port.id, target: pending.id } : { source: pending.id, target: port.id });
  }

  // Frame previews and ordered references can grow vertically after publication.
  // Reserve a column by width so these edits never push a card over its neighbor.
  function placeBeside(anchor: WorkflowNode, occupied: WorkflowNode[], kind: NodeKind): XYPosition {
    const gap = 48;
    const defaultWidth = (kind: NodeKind) => isGenerator(kind) ? 294 : 272;
    const widthOf = (node: WorkflowNode) => layout[node.id]?.measured?.width || defaultWidth(node.kind);
    let x = anchor.x + widthOf(anchor) + gap;
    const width = defaultWidth(kind);
    for (const node of [...occupied].sort((a, b) => a.x - b.x)) {
      if (x + width + gap <= node.x) break;
      x = Math.max(x, node.x + widthOf(node) + gap);
    }
    return { x, y: anchor.y };
  }

  useEffect(() => {
    const id = nodeToFocus.current;
    if (!id || !layout[id]?.measured) return;
    const card = Array.from(container.current?.querySelectorAll<HTMLElement>(".react-flow__node") ?? [])
      .find(element => element.dataset.id === id);
    const control = card?.querySelector("textarea") ?? card;
    if (control) { control.focus({ preventScroll: true }); nodeToFocus.current = null; }
    if (fitAfterAdd.current === id) {
      fitAfterAdd.current = null;
      // Fit only a small graph that was just extended in a compact viewport.
      void fitView({ ...fitOptions, maxZoom: Math.min(0.92, Math.max(getZoom(), 0.65)), duration: 0 });
    }
  }, [layout, fitView, getZoom]);

  function variation(id: string) {
    const next = current.current;
    const source = next.nodes.find(node => node.id === id);
    if (!source || busyIds.has(id)) return;
    const branch = continueIteration(next, source.id);
    focusIteration(next, branch);
  }

  function focusIteration(next: WorkflowGraph, branch: WorkflowGraph) {
    const generator = branch.nodes[branch.nodes.length - 1];
    if (generator && branch !== next && editingModels.models.length && !editingModels.models.some(option => option.model === generator.model)) {
      branch = { ...branch, nodes: branch.nodes.map(node => node === generator ? { ...node, model: editingModels.models[0].model } : node) };
    }
    const prompt = branch.nodes[branch.nodes.length - 2];
    if (!prompt || branch === next || !commit(branch)) return;
    setRemoved(null);
    selectNewNode(prompt);
    void setCenter(prompt.x + 136, prompt.y + 105, { zoom: Math.max(getZoom(), 0.75) });
  }

  function selectNewNode(node: WorkflowNode) {
    nodeToFocus.current = node.id;
    setLayout(previous => ({
      ...Object.fromEntries(Object.entries(previous).map(([key, value]) => [key, { ...value, selected: false }])),
      [node.id]: { ...previous[node.id], selected: true },
    }));
    setSelectedEdge(null);
  }

  function focusPrompt(generator: WorkflowNode) {
    const graph = current.current;
    let target = generator.kind !== "generate" ? generator : graph.edges
      .filter(edge => edge.target === generator.id)
      .map(edge => graph.nodes.find(node => node.id === edge.source))
      .find(node => node?.kind === "text");
    if (!target) {
      target = makeNode("text", generator.x - 345, generator.y);
      if (!commit(connectNodes({ ...graph, nodes: [...graph.nodes, target] }, target.id, generator.id))) return;
    }
    selectNewNode(target);
    void setCenter(target.x + 136, target.y + 94, { zoom: 1 });
  }

  function add(kind: NodeKind, point?: XYPosition) {
    const rect = container.current?.getBoundingClientRect();
    if (!rect) return;
    const next = current.current;
    const center = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    const anchor = next.nodes[next.nodes.length - 1];
    const position = point ?? (anchor ? placeBeside(anchor, next.nodes, kind) : { x: center.x - 136, y: center.y - 96 });
    const node = makeNode(kind, position.x, position.y);
    const options = kind === "generate" || kind === "textToImage" ? generationModels.models : editingModels.models;
    if (kind !== "text" && options.length && !options.some(option => option.model === node.model)) node.model = options[0].model;
    if (!commit({ ...next, nodes: [...next.nodes, node] })) return;
    setRemoved(null);
    selectNewNode(node);
    if (!point) {
      if (rect.width < 850 && next.nodes.length < 5) fitAfterAdd.current = node.id;
      else void setCenter(node.x + 136, node.y + 110, { zoom: Math.max(getZoom(), 0.75) });
    }
  }

  function dropNode(kind: NodeKind, screenPoint: XYPosition) {
    const rect = container.current?.getBoundingClientRect();
    if (!rect || screenPoint.x < rect.left || screenPoint.x >= rect.right
      || screenPoint.y < rect.top || screenPoint.y >= rect.bottom) return;
    add(kind, screenToFlowPosition(screenPoint));
  }

  function changeNodes(changes: NodeChange<CardNode>[]) {
    setLayout(previous => {
      const next = { ...previous };
      for (const change of changes) {
        if (change.type === "dimensions") next[change.id] = { ...next[change.id], measured: change.dimensions };
        if (change.type === "select") next[change.id] = { ...next[change.id], selected: change.selected };
        if (change.type === "position") next[change.id] = {
          ...next[change.id], position: change.dragging ? change.position : undefined,
        };
      }
      return next;
    });
    // Only write finished moves to the durable graph. Keyboard moves are already final.
    const positions = new Map<string, XYPosition>();
    for (const change of changes) {
      if (change.type === "position" && !change.dragging && change.position && !busyIds.has(change.id)) {
        positions.set(change.id, change.position);
      }
    }
    if (positions.size) {
      const next = current.current;
      commit({ ...next, nodes: next.nodes.map(node => positions.has(node.id) ? { ...node, ...positions.get(node.id) } : node) });
    }
  }

  function removeInput(node: WorkflowNode, id: string) {
    const source = connectedImageSource(current.current, node.id, id);
    if (source) {
      disconnect(edgeId({ source, target: node.id }));
    } else {
      update(node.id, { path: id === "local:legacy" ? "" : node.path,
        localImages: node.localImages?.filter(input => "local:" + input.id !== id),
        inputOrder: node.inputOrder?.filter(key => key !== id) });
    }
  }

  function inputsChanged(node: WorkflowNode) {
    if (!node.resultInputs || !node.resultPath || !isGenerator(node.kind)) return false;
    try { return node.resultInputs !== inputSignature(node, resolveInputs(graph, node.id)); }
    catch (error) { if (error instanceof GraphError) return true; throw error; }
  }

  const publishedSources = new Set(graph.nodes.map(node => node.snapshotSourceId).filter(Boolean));
  const nodes: CardNode[] = graph.nodes.map(node => {
    const imageInputs = orderedImages(graph, node);
    const options = node.kind === "imageToImage" || imageInputs.length ? editingModels : generationModels;
    return {
      id: node.id, type: "workflow", ...layout[node.id], position: layout[node.id]?.position ?? { x: node.x, y: node.y },
      ariaLabel: t(`nodes.types.${node.kind}`), dragHandle: ".workflow-card-header", draggable: !busyIds.has(node.id),
      data: { node, published: publishedSources.has(node.id),
        referenceOrigin: node.kind === "reference" && node.snapshotSourceId
          ? (node.snapshotRequestId ? "generated" : "capture") : undefined,
        needsPrompt: missingPrompts?.has(node.id), focusPrompt,
        inputsChanged: inputsChanged(node), imageInputs,
        modelAvailable: !node.unavailableModel && options.models.some(option => option.model === node.model),
        removeInput, editFrame: onEditFrame, inputError: inputErrors?.get(node.id), busy: busyIds.has(node.id), removable: !protectedNodes.has(node.id), pending, update, remove,
        port: selectPort, compare: onCompareRun ? setSetupId : undefined, viewComparison, run: onRun, pick: onPick, preview: path => setPreview({ nodeId: node.id, path }), variation, detach: onDetach },
    };
  });
  const titles = new Map(nodes.map(node => [node.id, node.ariaLabel]));
  const edges = graph.edges.map(edge => ({
    ...edge, id: edgeId(edge), selected: selectedEdge === edgeId(edge), interactionWidth: 22,
    ariaLabel: t("nodes.edgeLabel", { source: titles.get(edge.source), target: titles.get(edge.target) }),
  }));
  const selected = edges.find(edge => edge.selected);
  const message = notice || (pending ? t(pending.type === "source" ? "nodes.pickInput" : "nodes.pickOutput") : "");

  return <div className="workflow-stage"
    onKeyDown={event => {
      if (undoAvailable && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
        && event.key.toLowerCase() === "z" && event.target instanceof Element
        && !event.target.closest("input, textarea, select, [contenteditable=true]")) {
        event.preventDefault();
        undoRemoval();
        return;
      }
      if (event.key === "Escape") { setPending(null); setNotice(""); }
      if ((event.key !== "Delete" && event.key !== "Backspace") || !(event.target instanceof Element)) return;
      if (event.target.matches(".react-flow__node")) {
        event.preventDefault();
        const id = event.target.getAttribute("data-id");
        if (id) remove(id);
      } else if (event.target.matches(".react-flow__edge")) {
        event.preventDefault();
        const id = event.target.getAttribute("data-id");
        if (id) disconnect(id);
      }
    }}>
    <div className="workflow-deck">
    <NodeToolbar onAdd={add} onDropNode={dropNode} onUndo={undoRemoval} undoAvailable={undoAvailable} undoButton={undoButton} />
    <div className="workflow-viewport" ref={container}>
      <ReactFlow<CardNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={changeNodes}
        onEdgesChange={changes => {
          for (const change of changes) if (change.type === "select") {
            setSelectedEdge(previous => change.selected ? change.id : previous === change.id ? null : previous);
          }
        }}
        defaultViewport={initialViewport} fitView={!initialViewport}
        onViewportChange={viewport => { if (viewportRef) viewportRef.current = viewport; }}
        fitViewOptions={fitOptions} minZoom={fitOptions.minZoom} maxZoom={2} zoomOnDoubleClick={false}
        deleteKeyCode={null} multiSelectionKeyCode={null} selectionKeyCode={null}
        connectOnClick={false} onConnect={connect}
        onPaneClick={() => { setPending(null); setNotice(""); }}
        aria-label={t("nodes.canvas")} ariaLabelConfig={{
          "node.a11yDescription.default": t("nodes.nodeKeyboard"), "edge.a11yDescription.default": t("nodes.edgeKeyboard"),
          "node.a11yDescription.ariaLiveMessage": ({ x, y }) => t("nodes.nodeMoved", { x, y }),
        }}>
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--color-control-border)" />
        {selected && <Panel position="bottom-center" className="workflow-toolbar workflow-edge-actions">
          <IconButton
            icon={Unplug}
            label={t("nodes.disconnect")}
            size={15} disabled={busyIds.has(selected.source) || busyIds.has(selected.target)}
            onClick={() => disconnect(selected.id)}
          />
        </Panel>}
        {graph.nodes.length === 0 && <p className="workflow-empty">{t("nodes.empty")}</p>}
        {message && <div className="workflow-notice" role={notice ? "alert" : "status"}>
          <span>{message}</span>
          <IconButton
            icon={X}
            label={t(pending ? "nodes.cancelConnection" : "nodes.close")}
            size={14} className="workflow-icon-button"
            onClick={() => { setPending(null); setNotice(""); }}
          />
        </div>}
      </ReactFlow>
    </div>
    </div>
    {setupNode && onCompareRun && <ComparisonSetupDialog key={setupNode.id} initialModels={setupNode.unavailableModel ? [] : [setupNode.model]}
      settingsModel={setupNode.model} loading={comparisonModels.loading}
      options={comparisonModels.models.map(({ model, provider }) => ({
        model, provider, imageCount: comparisonParameters(setupNode, model).imageCount,
        disabledReason: referenceCount > (getImageModelCatalogEntry(model).maxReferenceImages ?? 16)
          ? t("nodes.errors.tooManyImages") : undefined,
      }))}
      onClose={() => setSetupId(null)}
      onStart={models => {
        const ordered = models.includes(setupNode.model)
          ? [setupNode.model, ...models.filter(model => model !== setupNode.model)] : models;
        const id = onCompareRun(setupNode.id, ordered);
        setSetupId(null);
        if (id) viewComparison(id);
      }} />}
    {comparisonId && runs.size > 0 && <ComparisonResultsDialog key={comparisonId} runs={[...runs.values()]}
      onClose={() => viewComparison(null)} onRetry={id => onCompareRetry?.(id)}
      onInspect={(id, path) => {
        const ref = outputs.get(id)?.find(node => node.snapshotImagePath === path);
        setPreview({ nodeId: ref?.id ?? id, path });
      }}
      onContinue={(id, path) => {
        const reference = outputs.get(id)?.find(ref => ref.snapshotImagePath === path);
        if (reference?.snapshotImageIndex === undefined) return;
        const next = current.current;
        const updated = continueComparisonImage(next, reference.id, reference.snapshotImageIndex);
        viewComparison(null);
        focusIteration(next, updated);
      }} />}
    {preview && <NodeImagePreview key={JSON.stringify([preview.nodeId, preview.path])} graph={graph}
      node={graph.nodes.find(node => node.id === preview.nodeId)} path={preview.path} onClose={() => setPreview(null)} />}
  </div>;
}

export default function NodeCanvas(props: Props) {
  return <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>;
}
