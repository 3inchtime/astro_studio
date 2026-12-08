import { Columns2, Image as ImageIcon, X } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { IconButton } from "../../components/common/IconButton";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import type { WorkflowGraph, WorkflowNode } from "./graph";
import EditImageCompare from "./EditImageCompare";
import { useNodeOriginals } from "./useNodeOriginals";
import WorkflowImage from "./WorkflowImage";
import "./nodeImagePreview.css";

export default function NodeImagePreview({ graph, node, path, onClose }: {
  graph: WorkflowGraph;
  node?: WorkflowNode;
  path: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { originalPaths, failed, loading } = useNodeOriginals(graph, node, path);
  const [compare, setCompare] = useState(true);
  const [ratio, setRatio] = useState(1);
  const dialog = useDialogFocus({ open: true, onClose });
  const hasOriginal = originalPaths.length > 0;
  return createPortal(<div className="node-image-preview-backdrop studio-modal-backdrop" onClick={e => {
    if (e.currentTarget === e.target) onClose();
  }}>
    <div role="dialog" aria-modal="true" aria-label={t("nodes.result")} ref={dialog} tabIndex={-1}
      style={{ "--image-ratio": ratio } as CSSProperties}
      className="node-image-preview studio-floating-panel">
      <header>
        <h2>{t("nodes.result")}</h2>
        {hasOriginal && <div className="node-image-preview-modes" role="group" aria-label={t("nodes.result")}>
          <button type="button" aria-pressed={!compare} onClick={() => setCompare(false)}>
            <ImageIcon size={15} aria-hidden />{t("nodes.editCompare.resultMode")}
          </button>
          <button type="button" aria-pressed={compare} onClick={() => setCompare(true)}>
            <Columns2 size={15} aria-hidden />{t("nodes.editCompare.compareMode")}
          </button>
        </div>}
        <IconButton icon={X} label={t("nodes.close")} onClick={onClose} />
      </header>
      {hasOriginal ? <EditImageCompare originals={originalPaths} result={path} comparing={compare} onAspectRatio={setRatio} />
        : <div className="node-image-single"><WorkflowImage key={path} path={path} alt={t("nodes.result")} onAspectRatio={setRatio} /></div>}
      {loading && <small role="status">{t("nodes.editCompare.loading")}</small>}
      {failed && <small role="status">{t("nodes.editCompare.unavailable")}</small>}
    </div>
  </div>, document.body);
}
