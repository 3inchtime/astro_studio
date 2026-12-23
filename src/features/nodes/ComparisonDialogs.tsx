import { useId, useRef, useState, type ReactNode } from "react";
import { ImageModelSettingsLink } from "../../components/generate/ConfiguredModelPicker";
import { createPortal } from "react-dom";
import { Aperture, ArrowRight, Check, Clock3, Columns2, GitBranchPlus, ImageOff, Images, LoaderCircle, Minus, Plus, RotateCcw, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { DEFAULT_IMAGE_MODEL, findImageModel, getImageModelCatalogEntry } from "../../lib/modelCatalog";
import type { ImageModel } from "../../types";
import WorkflowImage from "./WorkflowImage";
import "./comparison.css";

export interface ComparisonOption {
  model: ImageModel;
  imageCount: number;
  provider: string;
  disabledReason?: string;
}

export interface ComparisonRun {
  id: string;
  model: ImageModel;
  status: "queued" | "running" | "completed" | "failed" | "uncertain";
  images: string[];
  hasOriginal?: boolean;
  retryDisabled?: boolean;
  error?: string;
}

function Dialog({ title, onClose, wide, tools, children }: {
  title: string; onClose: () => void; wide?: boolean; tools?: ReactNode; children: ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  const ref = useDialogFocus({ open: true, onClose });
  return createPortal(<div className="comparison-backdrop studio-modal-backdrop" onClick={e => {
    if (e.target === e.currentTarget) onClose();
  }}>
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
      className={`comparison-dialog studio-floating-panel ${wide ? "comparison-wide" : ""}`}>
      <header className="comparison-header">
        <span className="comparison-emblem" aria-hidden><Columns2 size={21} strokeWidth={1.7} /></span>
        <h2 id={id}>{title}</h2>{tools}<button className="comparison-close" type="button" onClick={onClose} aria-label={t("nodes.close")}><X size={18} /></button></header>
      {children}
    </div>
  </div>, document.body);
}

export function ComparisonSetupDialog({ options, initialModels = [], settingsModel = DEFAULT_IMAGE_MODEL, loading = false, onStart, onClose }: {
  options: ComparisonOption[];
  initialModels?: ImageModel[];
  loading?: boolean;
  settingsModel?: ImageModel;
  onStart: (models: ImageModel[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState(initialModels);
  const selected = options.filter(option => !option.disabledReason && checked.includes(option.model));
  return <Dialog title={t("nodes.compare.setup")} onClose={onClose}>
    <div className="comparison-models">
    <fieldset className="comparison-options" aria-busy={loading}><legend>{t("nodes.compare.choose")}</legend>
      {!loading && options.length === 0 && <p role="status">{t("modelPicker.empty")} <ImageModelSettingsLink model={settingsModel} /></p>}
      {[...new Set(options.map(option => option.provider))].map(provider => <div key={provider} className="comparison-provider">
        <h3>{provider}</h3>
        <div className="comparison-options-grid">{options.filter(option => option.provider === provider).map(({ model, imageCount, disabledReason }) => <label key={model}>
          <input type="checkbox" disabled={!!disabledReason} checked={!disabledReason && checked.includes(model)}
            onChange={e => setChecked(e.target.checked ? [...checked, model] : checked.filter(item => item !== model))} />
          <span className="comparison-option-copy"><strong>{t(getImageModelCatalogEntry(model).i18nKey)}</strong>
            <small aria-hidden={!disabledReason}>{disabledReason || <><Images size={12} aria-hidden />{t("generate.countValue", { count: imageCount })}</>}</small>
          </span>
          <span className="comparison-check" aria-hidden><Check size={13} strokeWidth={2.5} /></span>
        </label>)}</div>
      </div>)}
    </fieldset>
    </div>
    <footer><output>{t("nodes.compare.estimate", { requests: selected.length, images: selected.reduce((sum, option) => sum + option.imageCount, 0) })}</output>
      <button className="comparison-primary" type="button" disabled={selected.length < 2}
        onClick={() => onStart(selected.map(option => option.model))}>{t("nodes.compare.start")}<ArrowRight size={15} aria-hidden /></button></footer>
  </Dialog>;
}

const fit = { scale: 1, x: 0, y: 0 };
function clampPan(value: number, scale: number) {
  const limit = (scale - 1) / 2;
  return Math.min(limit, Math.max(-limit, value));
}

export function ComparisonResultsDialog({ runs, onRetry, onContinue, onInspect, onClose, busy = false }: {
  runs: ComparisonRun[];
  onRetry: (runId: string) => void;
  onContinue: (runId: string, path: string) => void;
  onInspect?: (runId: string, path: string) => void;
  onClose: () => void;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const [view, setView] = useState(fit);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const drag = useRef<{ id: number; left: number; top: number; x: number; y: number } | null>(null);
  const hint = useId();
  function zoom(step: number) {
    setView(previous => {
      const scale = Math.min(4, Math.max(1, previous.scale + step));
      return { scale, x: clampPan(previous.x, scale), y: clampPan(previous.y, scale) };
    });
  }
  const tools = <div className="comparison-tools">
    <button type="button" onClick={() => zoom(-0.5)} disabled={view.scale === 1} aria-label={t("nodes.zoomOut")}><Minus size={15} /></button>
    <output>{Math.round(view.scale * 100)}%</output>
    <button type="button" onClick={() => zoom(0.5)} disabled={view.scale === 4} aria-label={t("nodes.zoomIn")}><Plus size={15} /></button>
    <button type="button" className="comparison-reset" onClick={() => setView(fit)} aria-label={t("nodes.compare.reset")}><RotateCcw size={15} /></button>
  </div>;
  return <Dialog wide title={t("nodes.compare.results")} onClose={onClose} tools={tools}>
    <span className="sr-only" id={hint}>{t("nodes.compare.pan")}</span>
    <div className="comparison-results">
      {runs.map(run => {
        const entry = findImageModel(run.model);
        const model = entry ? t(entry.i18nKey) : run.model;
        const path = run.images.includes(selected[run.id]) ? selected[run.id] : run.images[0];
        const label = (i: number) => t("nodes.compare.image", { model, n: i + 1 });
        const StateIcon = run.status === "running" ? LoaderCircle : run.status === "queued" ? Clock3 : ImageOff;
        return <section key={run.id} className="comparison-card" data-status={run.status} aria-label={model}>
          <div className="comparison-card-heading"><Aperture size={16} aria-hidden /><h3>{model}</h3><span role="status">{t(`nodes.compare.status.${run.status}`)}</span></div>
          <div className="comparison-image" tabIndex={path ? 0 : undefined} aria-describedby={path ? hint : undefined}
            role={path ? "group" : undefined} aria-label={path ? label(run.images.indexOf(path)) : undefined}
            onKeyDown={event => {
              const vector = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] }[event.key];
              if (!vector || !path || view.scale === 1) return;
              event.preventDefault();
              setView(v => ({ ...v, x: clampPan(v.x + vector[0] * .05, v.scale), y: clampPan(v.y + vector[1] * .05, v.scale) }));
            }}
            onPointerDown={e => {
              if (!path || view.scale === 1 || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, left: e.clientX, top: e.clientY, x: view.x, y: view.y };
            }}
            onLostPointerCapture={() => { drag.current = null; }}
            onPointerMove={e => {
              const origin = drag.current;
              if (!origin || origin.id !== e.pointerId) return;
              const { width, height } = e.currentTarget.getBoundingClientRect();
              if (!width || !height) return;
              setView(v => ({ ...v, x: clampPan(origin.x + (e.clientX - origin.left) / width, v.scale), y: clampPan(origin.y + (e.clientY - origin.top) / height, v.scale) }));
            }}>
            {!path && <StateIcon className="comparison-placeholder" size={32} strokeWidth={1.3} aria-hidden />}
            {path && <div className="comparison-image-inner" style={{ transform: `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.scale})` }}>
              <WorkflowImage key={path} path={path} alt={label(run.images.indexOf(path))} />
            </div>}
          </div>
          {run.images.length > 1 && <div className="comparison-thumbs">{run.images.map((image, index) =>
            <button type="button" key={image} aria-pressed={image === path} aria-label={label(index)}
              onClick={() => setSelected(previous => ({ ...previous, [run.id]: image }))}>
              <WorkflowImage path={image} alt="" />
            </button>)}</div>}
          {path && run.hasOriginal && onInspect && <button type="button" onClick={() => onInspect(run.id, path)}>
            <Columns2 size={15} aria-hidden />{t("nodes.editCompare.action")}
          </button>}
          {run.error && <p className="comparison-error">{run.error}</p>}
          {run.status === "failed" && <button type="button" disabled={busy || run.retryDisabled} onClick={() => onRetry(run.id)}>{t("nodes.compare.retry")}</button>}
          {run.status === "completed" && path && <button type="button" className="comparison-continue" disabled={busy}
            onClick={() => onContinue(run.id, path)}><GitBranchPlus size={15} aria-hidden />{t("nodes.compare.continue")}<ArrowRight size={15} aria-hidden /></button>}
        </section>;
      })}
    </div>
  </Dialog>;
}
