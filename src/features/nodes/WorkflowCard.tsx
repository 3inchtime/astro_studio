import { IconButton } from "../../components/common/IconButton";
import { Handle, Position, useViewport, type Node, type NodeProps } from "@xyflow/react";
import {
  Aperture, Box, Frame, Images, Scan,
  GitBranchPlus, Columns2,
  GripVertical,
  Image as ImageIcon,
  ImagePlus,
  LoaderCircle,
  Play,
  TextCursorInput,
  Trash2,
  Unlink,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import WorkflowImage from "./WorkflowImage";
import ConfiguredModelPicker from "../../components/generate/ConfiguredModelPicker";
import { getImageModelCatalogEntry } from "../../lib/modelCatalog";
import NodeImageInputs from "./NodeImageInputs";
import { isGenerator, type ImageInput, type WorkflowNode } from "./graph";

export const nodeIcons = { text: TextCursorInput, reference: ImagePlus, generate: Aperture, textToImage: Aperture, imageToImage: Images, model: Box, canvas: Frame };
export type Port = { id: string; type: "source" | "target" };
export type CardNode = Node<{
  node: WorkflowNode;
  inputError?: string;
  needsPrompt?: boolean;
  focusPrompt?: (node: WorkflowNode) => void;
  modelAvailable: boolean;
  imageInputs: ImageInput[];
  referenceOrigin?: "generated" | "capture";
  published: boolean;
  inputsChanged: boolean;
  removeInput: (node: WorkflowNode, id: string) => void;
  editFrame?: (node: WorkflowNode) => void;
  busy: boolean;
  removable: boolean;
  pending: Port | null;
  update: (id: string, edit: Partial<WorkflowNode>) => void;
  remove: (id: string) => void;
  port: (port: Port) => void;
  run: (id: string) => void;
  pick: (id: string) => void;
  preview: (path: string) => void;
  variation: (id: string) => void;
  compare?: (id: string) => void;
  viewComparison: (id: string) => void;
  detach?: (id: string) => void;
}, "workflow">;

export default function WorkflowCard({ data }: NodeProps<CardNode>) {
  const { t } = useTranslation();
  const { node, busy } = data;
  const { zoom } = useViewport();
  const error = data.inputError || node.error;
  const title = data.referenceOrigin ? t(`nodes.referenceOrigin.${data.referenceOrigin}`) : t(`nodes.types.${node.kind}`);
  const Icon = nodeIcons[node.kind];
  const running = busy && Boolean(node.clientRequestId || node.jobId);
  const path = node.kind === "reference" ? data.imageInputs.find(image => image.path)?.path : node.resultPath;

  const generator = isGenerator(node.kind);
  const frame = node.kind === "model" || node.kind === "canvas";
  const { parameterCapabilities: options, parameterDefaults: defaults } = getImageModelCatalogEntry(node.model);

  function port(type: Port["type"]) {
    const input = type === "target";
    const label = t(input ? "nodes.connectInput" : "nodes.connectOutput", { name: title });
    const pending = data.pending?.id === node.id && data.pending.type === type;
    function choose() {
      if (!busy) data.port({ id: node.id, type });
    }
    return <Handle type={type} position={input ? Position.Left : Position.Right} isConnectable={!busy}
      isConnectableStart={!busy} isConnectableEnd={!busy}
      className={`workflow-port ${pending ? "is-pending" : ""}`} role="button"
      tabIndex={busy ? -1 : 0} aria-disabled={busy} aria-pressed={pending} aria-label={label} title={label}
      onClick={event => { event.stopPropagation(); choose(); }}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          choose();
        }
      }} />;
  }

  const summaryStatus = running ? t("nodes.running") : data.needsPrompt ? t("generationDesign.needsPrompt") :
    error || (generator && !data.modelAvailable) ? t("generationDesign.needsAttention") :
    path ? t("generationDesign.hasImage") : t(generator || node.text?.trim() ? "generationDesign.ready" : "generationDesign.emptyNode");
  return <article data-overview={zoom < 0.52 || undefined} className={`workflow-card workflow-card-${node.kind}`}>
    {zoom < 0.52 && <div aria-hidden className="workflow-overview" style={{fontSize: 12 / zoom}}>
      <strong>{title}</strong>{summaryStatus && <span>{summaryStatus}</span>}
    </div>}
    <header className="workflow-card-header">
      <span className="workflow-card-icon"><Icon size={18} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <GripVertical className="workflow-drag-handle" size={16} aria-hidden />
      <button type="button" className="nodrag workflow-icon-button workflow-remove"
        aria-label={t("nodes.remove")} title={t("nodes.remove")} disabled={!data.removable}
        onClick={() => data.remove(node.id)}><Trash2 size={15} /></button>
    </header>
    <div className="workflow-ports">
      {["generate", "imageToImage", "canvas", "reference"].includes(node.kind) && <span>{t("nodes.inputs")}{port("target")}</span>}
      <span className="workflow-output">{t(node.kind === "text" ? "nodes.textOutput" : "nodes.imageOutput")}{port("source")}</span>
    </div>
    <div className="workflow-card-body nodrag nopan">
      {(node.kind === "text" || node.kind === "textToImage" || node.kind === "imageToImage") && <textarea className="nowheel" value={node.text}
        aria-label={title} placeholder={t("nodes.promptPlaceholder")} disabled={busy}
        onChange={event => data.update(node.id, { text: event.target.value })} />}
      {node.kind === "reference" && path && <button type="button" className="workflow-image-box workflow-result"
        onClick={() => data.preview(path)} aria-label={title}><WorkflowImage key={path} path={path} alt={title} /></button>}
      {(node.kind === "reference" || node.kind === "imageToImage") && <NodeImageInputs data={data} />}
      {frame && <>
        {path && <button className="workflow-image-box workflow-result" type="button" onClick={() => data.preview(path)} aria-label={t("nodes.fixedView")}>
          <WorkflowImage key={path} path={path} alt={t("nodes.fixedView")} />
        </button>}
        <button className="workflow-secondary" type="button" disabled={busy} onClick={() => data.editFrame?.(node)}>
          <Scan size={16} aria-hidden />{t(node.kind === "canvas" ? "nodes.openCanvas" : node.documentId ? "nodes.openModel" : "nodes.uploadModel")}
        </button>
      </>}
      {generator && <>
        {path ? <button className="workflow-image-box workflow-result" type="button"
          onClick={() => data.preview(path)} aria-label={t("nodes.result")} title={t("nodes.result")}>
          <WorkflowImage key={path} path={path} alt={t("nodes.result")} />
        </button> : <div className="workflow-image-box workflow-empty-preview">
          <ImageIcon size={28} strokeWidth={1.4} aria-hidden="true" />
          <span>{t("nodes.noResult")}</span>
        </div>}
        {node.results && node.results.length > 1 && <div className="workflow-output-options">
          {node.results.map((image, i) => <button type="button" key={image} aria-pressed={image === path} disabled={busy}
            aria-label={t("nodes.selectResult", { n: i + 1 })} title={t("nodes.selectResult", { n: i + 1 })}
            onClick={() => data.update(node.id, { resultPath: image })}><WorkflowImage path={image} alt="" /></button>)}
        </div>}
        {data.inputsChanged && <span role="status" className="workflow-stale">{t("nodes.changed")}</span>}
        <ConfiguredModelPicker label={t("nodes.model")} value={node.model} disabled={busy}
            unavailableName={node.unavailableModel} editing={node.kind === "imageToImage" || data.imageInputs.length > 0}
            onChange={model => data.update(node.id, { model, unavailableModel: undefined, size: undefined, aspectRatio: undefined, imageCount: undefined })} />
        <div className="workflow-settings">
          {options.aspectRatios?.length ? <label className="workflow-model"><span>{t("generate.aspectRatioLabel")}</span>
            <select disabled={busy} value={node.aspectRatio ?? defaults.aspectRatio} onChange={event => data.update(node.id, { aspectRatio: event.target.value })}>
              {options.aspectRatios.map(ratio => <option key={ratio}>{ratio}</option>)}
            </select></label> : options.sizes.length > 1 && <label className="workflow-model"><span>{t("gallery.size")}</span>
            <select disabled={busy} value={node.size ?? defaults.size} onChange={event => data.update(node.id, { size: event.target.value as WorkflowNode["size"] })}>
              {options.sizes.map(size => <option key={size} value={size}>{size === "auto" ? t("generate.quality.auto") : size}</option>)}
            </select></label>}
          {options.imageCounts.length > 1 && <label className="workflow-model"><span>{t("gallery.imageCount")}</span>
            <select disabled={busy} value={node.imageCount ?? defaults.imageCount} onChange={event => data.update(node.id, { imageCount: Number(event.target.value) })}>
              {options.imageCounts.map(count => <option key={count} value={count}>{t("generate.countValue",{count})}</option>)}
            </select></label>}
        </div>
        {node.clientRequestId && node.error && data.detach
          ? <IconButton icon={Unlink} label={t("nodes.detachRequest")} className="workflow-secondary" onClick={() => data.detach?.(node.id)} />
          : <button type="button" className="workflow-run" aria-busy={running} disabled={busy || !data.modelAvailable || data.needsPrompt} onClick={() => data.run(node.id)} title={t(running ? "nodes.running" : "nodes.run")} aria-label={t(running ? "nodes.running" : "nodes.run")}>{running ? <LoaderCircle size={15} className="animate-spin motion-reduce:animate-none" /> : <Play size={15} aria-hidden />}<span>{t(running ? "nodes.running" : "nodes.run")}</span></button>}
        {error && <p className="workflow-error nowheel" role="alert">{error}
          {data.needsPrompt && <button type="button" className="focus-ring" disabled={busy}
            onClick={() => data.focusPrompt?.(node)}>{t("generationDesign.writePrompt")}</button>}
        </p>}
        {data.compare && <div className="workflow-comparison-actions">
          {node.comparisonId && <button type="button" className="workflow-secondary" onClick={() => data.viewComparison(node.comparisonId!)}>
            <Columns2 size={15} aria-hidden />{t("nodes.compare.results")}
          </button>}
          <button type="button" className="workflow-secondary" disabled={busy} onClick={() => data.compare?.(node.id)}>
            <GitBranchPlus size={15} aria-hidden />{t("nodes.compare.setup")}
          </button>
        </div>}
      </>}
      {path && Boolean(node.resultOriginalPaths?.length || node.comparisonResultRequestId && node.comparisonRequest?.paths.length)
        && (generator || node.snapshotImagePath === path || node.results?.includes(path)) && <button type="button"
          className="workflow-secondary" onClick={() => data.preview(path)}>
          <Columns2 size={15} aria-hidden />{t("nodes.editCompare.action")}
        </button>}
      {node.kind === "reference" && node.comparisonId && <button type="button" className="workflow-secondary"
        onClick={() => data.viewComparison(node.comparisonId!)}>
        <Columns2 size={15} aria-hidden />{t("nodes.compare.results")}
      </button>}
      {path && !data.published && <button type="button" className="workflow-secondary" disabled={busy} onClick={() => data.variation(node.id)}>
        <GitBranchPlus size={15} aria-hidden />{t("nodes.variation")}</button>}
      {!generator && error && <p className="workflow-error nowheel" role="alert">{error}</p>}
    </div>
  </article>;
}
