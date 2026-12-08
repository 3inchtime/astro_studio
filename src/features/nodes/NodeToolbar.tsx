import { IconButton } from "../../components/common/IconButton";
import { useReactFlow, useViewport, type XYPosition } from "@xyflow/react";
import { LocateFixed, Scan, Minus, Plus, Undo2 } from "lucide-react";
import { useRef, useState, type PointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { paletteKinds, type NodeKind } from "./graph";
import { nodeIcons } from "./WorkflowCard";

export const fitOptions = { padding: 0.12, minZoom: Number.EPSILON, maxZoom: 1 };

function ZoomControls() {
  const { t } = useTranslation();
  const { zoomIn, zoomOut, fitView, getNodes, setCenter } = useReactFlow();
  const { zoom } = useViewport();
  return <div className="workflow-toolbar workflow-zoom">
    <button aria-label={t("nodes.zoomOut")} title={t("nodes.zoomOut")} disabled={zoom <= fitOptions.minZoom} onClick={() => void zoomOut()}><Minus size={16} /></button>
    <span>{zoom < 0.01 ? "<1" : Math.round(zoom * 100)}%</span>
    <button aria-label={t("nodes.zoomIn")} title={t("nodes.zoomIn")} disabled={zoom >= 2} onClick={() => void zoomIn()}><Plus size={16} /></button>
    <i aria-hidden="true" />
    <button className="workflow-locate" title={t("generationDesign.locateNode")} aria-label={t("generationDesign.locateNode")} onClick={() => {
      const nodes = getNodes();
      const target = nodes.find(node => node.selected) ?? nodes.find(node => (node.data.node as {kind?:string})?.kind === "generate") ?? nodes[0];
      if (target) void setCenter(target.position.x + (target.measured?.width ?? 272)/2, target.position.y + (target.measured?.height ?? 220)/2, {zoom:1});
    }}><LocateFixed size={16} aria-hidden /><span>{t("generationDesign.locateNode")}</span></button>
    <button className="workflow-fit" aria-label={t("nodes.fit")} title={t("nodes.fit")} onClick={() => void fitView(fitOptions)}><Scan size={16} aria-hidden /></button>
  </div>;
}

type PaletteProps = {
  onAdd: (kind: NodeKind) => void;
  onDropNode: (kind: NodeKind, screenPoint: XYPosition) => void;
};

function PaletteButton({ kind, onAdd, onDropNode }: PaletteProps & { kind: NodeKind }) {
  const { t } = useTranslation();
  const label = t(`nodes.types.${kind}`);
  const Icon = nodeIcons[kind];
  const gesture = useRef<{ id: number; start: XYPosition; dragged: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [ghost, setGhost] = useState<XYPosition | null>(null);

  function track(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return false;
    if (Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) >= 5) active.dragged = true;
    return active.dragged;
  }

  function cancel() {
    if (!gesture.current) return;
    suppressClick.current = true;
    gesture.current = null;
    setGhost(null);
  }

  return <>
    <button type="button" className="focus-ring workflow-add-node" aria-label={label} title={label}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick.current = false;
        gesture.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, dragged: false };
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (track(event)) setGhost({ x: event.clientX, y: event.clientY });
      }}
      onPointerUp={event => {
        if (gesture.current?.id !== event.pointerId) return;
        const dragged = track(event);
        gesture.current = null;
        setGhost(null);
        if (dragged) {
          suppressClick.current = true;
          onDropNode(kind, { x: event.clientX, y: event.clientY });
        }
      }}
      onPointerCancel={event => { if (gesture.current?.id === event.pointerId) cancel(); }}
      onLostPointerCapture={event => { if (gesture.current?.id === event.pointerId) cancel(); }}
      onKeyDown={event => { if (event.key === "Escape") cancel(); }}
      onClick={event => { if (!suppressClick.current || event.detail === 0) onAdd(kind); }}
    ><Icon size={16} aria-hidden /></button>
    {ghost && createPortal(<div aria-hidden className="workflow-drag-preview"
      style={{ left: ghost.x, top: ghost.y }}><Icon size={16} />{label}</div>, document.body)}
  </>;
}

export default function NodeToolbar({ onAdd, onDropNode, onUndo, undoAvailable, undoButton }: PaletteProps & {
  onUndo: () => void;
  undoAvailable: boolean;
  undoButton: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation();
  return <div className="workflow-command-bar">
    <div className="workflow-toolbar workflow-palette">
      <div role="group" aria-label={t("nodes.add")}>
        {paletteKinds.map(kind => <PaletteButton key={kind} kind={kind} onAdd={onAdd} onDropNode={onDropNode} />)}
      </div>
    </div>
    <div className="workflow-view-tools">
      <IconButton
        icon={Undo2}
        label={t("nodes.undoRemove")}
        size={16} ref={undoButton} className="workflow-icon-button workflow-undo"
        disabled={!undoAvailable} onClick={onUndo}
      />
      <ZoomControls />
    </div>
  </div>;
}
