import { IconButton } from "../../components/common/IconButton";
import { useReactFlow, useViewport } from "@xyflow/react";
import { Scan, Minus, Plus, Undo2 } from "lucide-react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { NodeKind } from "./graph";
import { nodeIcons } from "./WorkflowCard";

export const kinds: NodeKind[] = ["text", "reference", "generate"];
export const dragFormat = "application/x-astro-workflow-node";
export const fitOptions = { padding: 0.12, maxZoom: 1 };

function ZoomControls() {
  const { t } = useTranslation();
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { zoom } = useViewport();
  return <div className="workflow-toolbar workflow-zoom">
    <button aria-label={t("nodes.zoomOut")} title={t("nodes.zoomOut")} disabled={zoom <= 0.2} onClick={() => void zoomOut()}><Minus size={16} /></button>
    <span>{Math.round(zoom * 100)}%</span>
    <button aria-label={t("nodes.zoomIn")} title={t("nodes.zoomIn")} disabled={zoom >= 2} onClick={() => void zoomIn()}><Plus size={16} /></button>
    <i aria-hidden="true" />
    <button aria-label={t("nodes.fit")} title={t("nodes.fit")} onClick={() => void fitView(fitOptions)}><Scan size={16} /></button>
  </div>;
}

export default function NodeToolbar({ onAdd, onUndo, undoAvailable, undoButton }: {
  onAdd: (kind: NodeKind) => void;
  onUndo: () => void;
  undoAvailable: boolean;
  undoButton: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation();
  return <div className="workflow-command-bar">
    <div className="workflow-toolbar workflow-palette">
      <div role="group" aria-label={t("nodes.add")}>
        {kinds.map(kind => {
          const Icon = nodeIcons[kind];
          const label = t(`nodes.types.${kind}`);
          return (
            <button type="button" className="focus-ring workflow-add-node"
              key={kind}
              aria-label={label}
              title={label}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(dragFormat, kind);
                event.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => onAdd(kind)}
            >
              <Icon size={16} aria-hidden />
            </button>
          );
        })}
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
