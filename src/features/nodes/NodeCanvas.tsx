import { IconButton } from "../../components/common/IconButton";
import {
  Background, BackgroundVariant, Panel, ReactFlow, ReactFlowProvider, useReactFlow,
  type Connection, type Edge, type NodeChange, type Viewport, type XYPosition,
} from "@xyflow/react";
import { Unplug, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { connectedImageSource, connectNodes, GraphError, inputSignature, isGenerator, makeNode, orderedImages, resolveInputs, type NodeKind, type WorkflowGraph, type WorkflowNode } from "./graph";
import { continueIteration } from "./graphComposition";
import WorkflowImage from "./WorkflowImage";
import WorkflowCard, { type CardNode, type Port } from "./WorkflowCard";
import NodeToolbar, { dragFormat, fitOptions, kinds } from "./NodeToolbar";
import "@xyflow/react/dist/style.css";
import "./nodes.css";

type Props = {
  viewportRef?: RefObject<Viewport | null>;
  inputErrors?: ReadonlyMap<string, string>;
  graph: WorkflowGraph;
  onChange: (graph: WorkflowGraph) => boolean | void;
  onEditFrame?: (node: WorkflowNode) => void;
  onRun: (id: string) => void;
  onPick: (id: string) => void;
  onDetach?: (id: string) => void;
  busyIds: ReadonlySet<string>;
};

type Layout = Pick<CardNode, "measured" | "selected"> & { position?: XYPosition };
const nodeTypes = { workflow: WorkflowCard };
const edgeId = (edge: Pick<Edge, "source" | "target">) => JSON.stringify([edge.source, edge.target]);

function Canvas({ viewportRef, inputErrors, graph, onChange, onRun, onPick, onEditFrame, onDetach, busyIds }: Props) {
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
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [pending, setPending] = useState<Port | null>(null);
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState("");
  const dialog = useDialogFocus({ open: Boolean(preview), onClose: () => setPreview("") });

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
      [node.id]: { selected: true },
    }));
    setSelectedEdge(null);
  }

  function add(kind: NodeKind, point?: XYPosition) {
    const rect = container.current?.getBoundingClientRect();
    if (!rect) return;
    const next = current.current;
    const center = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    const anchor = next.nodes[next.nodes.length - 1];
    const position = point ?? (anchor ? placeBeside(anchor, next.nodes, kind) : { x: center.x - 136, y: center.y - 96 });
    const node = makeNode(kind, position.x, position.y);
    if (!commit({ ...next, nodes: [...next.nodes, node] })) return;
    setRemoved(null);
    selectNewNode(node);
    if (!point) {
      if (rect.width < 850 && next.nodes.length < 5) fitAfterAdd.current = node.id;
      else void setCenter(node.x + 136, node.y + 110, { zoom: Math.max(getZoom(), 0.75) });
    }
  }

  function drop(event: DragEvent) {
    const kind = event.dataTransfer.getData(dragFormat) as NodeKind;
    if (kinds.includes(kind)) {
      event.preventDefault();
      add(kind, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
    }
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
  const nodes: CardNode[] = graph.nodes.map(node => ({
    id: node.id, type: "workflow", ...layout[node.id], position: layout[node.id]?.position ?? { x: node.x, y: node.y },
    ariaLabel: t(`nodes.types.${node.kind}`), dragHandle: ".workflow-card-header", draggable: !busyIds.has(node.id),
    data: { node, published: publishedSources.has(node.id),
      referenceOrigin: node.kind === "reference" && node.snapshotSourceId
        ? (node.snapshotRequestId ? "generated" : "capture") : undefined,
      inputsChanged: inputsChanged(node), imageInputs: orderedImages(graph, node),
      removeInput, editFrame: onEditFrame, inputError: inputErrors?.get(node.id), busy: busyIds.has(node.id), removable: !protectedNodes.has(node.id), pending, update, remove,
      port: selectPort, run: onRun, pick: onPick, preview: setPreview, variation, detach: onDetach },
  }));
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
    <NodeToolbar onAdd={add} onUndo={undoRemoval} undoAvailable={undoAvailable} undoButton={undoButton} />
    <div className="workflow-viewport" ref={container}>
      <ReactFlow<CardNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={changeNodes}
        onEdgesChange={changes => {
          for (const change of changes) if (change.type === "select") {
            setSelectedEdge(previous => change.selected ? change.id : previous === change.id ? null : previous);
          }
        }}
        defaultViewport={initialViewport} fitView={!initialViewport}
        onViewportChange={viewport => { if (viewportRef) viewportRef.current = viewport; }}
        fitViewOptions={fitOptions} minZoom={0.2} maxZoom={2} zoomOnDoubleClick={false}
        deleteKeyCode={null} multiSelectionKeyCode={null} selectionKeyCode={null}
        connectOnClick={false} onConnect={connect}
        onPaneClick={() => { setPending(null); setNotice(""); }}
        onDragOver={event => {
          if (event.dataTransfer.types.includes(dragFormat)) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }
        }} onDrop={drop}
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
    {preview && createPortal(<div className="workflow-preview-backdrop studio-modal-backdrop" onClick={() => setPreview("")}>
      <div ref={dialog} className="workflow-preview-dialog" role="dialog" aria-modal="true"
        aria-label={t("nodes.result")} onClick={event => event.stopPropagation()}>
        <header className="workflow-preview-heading">
          <h2>{t("nodes.result")}</h2>
          <IconButton icon={X} label={t("nodes.close")} size={19} className="workflow-icon-button" onClick={() => setPreview("")} />
        </header>
        <WorkflowImage key={preview} path={preview} alt={t("nodes.result")} />
      </div>
    </div>, document.body)}
  </div>;
}

export default function NodeCanvas(props: Props) {
  return <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>;
}
