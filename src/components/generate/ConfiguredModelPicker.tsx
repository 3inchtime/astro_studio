import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { Link, useInRouterContext, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ImageModel } from "../../types";
import { getImageModelCatalogEntry, imageModelStatus } from "../../lib/modelCatalog";
import { useConfiguredImageModels } from "../../lib/useConfiguredImageModels";
import "./ConfiguredModelPicker.css";

interface Props {
  value: ImageModel;
  editing: boolean;
  onChange: (model: ImageModel) => void;
  disabled?: boolean;
  unavailableName?: string;
  label: string;
  onConfigure?: () => void;
  configurationActionElsewhere?: boolean;
}

function SettingsLink({ model, text }: { model: ImageModel; text: string }) {
  const location = useLocation();
  const params = new URLSearchParams({ tab: "model", model, returnTo: location.pathname + location.search });
  return <Link className="model-picker-settings focus-ring" to={`/settings?${params}`}>{text}</Link>;
}

export function ImageModelSettingsLink({ model, text }: { model: ImageModel; text?: string }) {
  const { t } = useTranslation();
  const inRouter = useInRouterContext();
  const label = text ?? t("modelPicker.settings");
  return inRouter ? <SettingsLink model={model} text={label} />
    : <a className="model-picker-settings focus-ring" href={`/settings?tab=model&model=${model}`}>{label}</a>;
}

export default function ConfiguredModelPicker({ value, editing, onChange, disabled, unavailableName, label, onConfigure, configurationActionElsewhere }: Props) {
  const { t } = useTranslation();
  const { models, loading } = useConfiguredImageModels(editing);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<ImageModel>();
  const [position, setPosition] = useState<React.CSSProperties>({});
  const groups = new Map<string, ImageModel[]>();
  for (const { model, provider } of models) {
    if (!groups.has(provider)) groups.set(provider, []);
    groups.get(provider)!.push(model);
  }
  const ordered = [...groups.values()].flat();
  const selected = unavailableName ? undefined : models.find(choice => choice.model === value);
  const active = highlight && ordered.includes(highlight) ? highlight : selected?.model ?? ordered[0];
  const expanded = open && !disabled && ordered.length > 0;
  const modelName = (model: ImageModel) => {
    const entry = getImageModelCatalogEntry(model);
    return t(entry.i18nKey, { defaultValue: entry.label });
  };
  const choose = (model: ImageModel) => {
    onChange(model);
    setOpen(false);
    trigger.current?.focus();
  };

  useLayoutEffect(() => {
    if (!expanded) return;
    const place = () => {
      const rect = trigger.current!.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 16);
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const flip = below < 230 && above > below;
      setPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        width, maxHeight: Math.max(60, Math.min(340, flip ? above : below)),
        ...(flip ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      });
    };
    place();
    const outside = (event: PointerEvent) => {
      if (!trigger.current?.contains(event.target as Node) && !list.current?.contains(event.target as Node)) setOpen(false);
    };
    const outsideWheel = (event: WheelEvent) => {
      if (!list.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("wheel", outsideWheel, { capture: true, passive: true });
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("wheel", outsideWheel, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [expanded]);
  useEffect(() => {
    if (expanded && active) document.getElementById(id + active)?.scrollIntoView?.({ block: "nearest" });
  }, [expanded, active, id]);
  const status = selected ? modelName(value) : loading ? t("modelPicker.loading")
    : t("modelPicker.unavailable", { name: unavailableName || modelName(value) });
  const configureText = t("modelPicker.settings");

  return <div className="configured-model-picker nodrag nowheel">
    <label htmlFor={id}>{label}</label>
    <button ref={trigger} id={id} type="button" role="combobox" aria-label={label}
      aria-expanded={expanded} aria-haspopup="listbox" aria-controls={expanded ? id + "-list" : undefined}
      aria-activedescendant={expanded ? id + active : undefined}
      disabled={disabled || !ordered.length} className="model-picker-trigger studio-input focus-ring"
      title={status} onClick={() => { setHighlight(selected?.model ?? ordered[0]); setOpen(!expanded); }}
      onBlur={() => setOpen(false)} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        const key = event.key;
        if (key === "Tab") { setOpen(false); return; }
        if (!["ArrowDown", "ArrowUp", "Home", "End", "Escape", "Enter", " "].includes(key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (key === "Escape") { setOpen(false); return; }
        if (expanded && (key === "Enter" || key === " ") && active) { choose(active); return; }
        setOpen(true);
        if (key === "Home") setHighlight(ordered[0]);
        else if (key === "End") setHighlight(ordered[ordered.length - 1]);
        else if (!expanded) setHighlight(selected?.model ?? ordered[0]);
        else {
          const index = ordered.indexOf(active);
          setHighlight(ordered[(index + (key === "ArrowUp" ? -1 : 1) + ordered.length) % ordered.length]);
        }
      }}>
      <span>{status}</span><ChevronDown size={14} aria-hidden />
    </button>
    {!configurationActionElsewhere && !loading && !models.length && <span className="model-picker-empty" role="status">{t("modelPicker.empty")}</span>}
    {!configurationActionElsewhere && !selected && !loading && !disabled && (onConfigure
      ? <button type="button" onClick={onConfigure} className="model-picker-settings focus-ring">{configureText}</button>
      : <ImageModelSettingsLink model={value} text={configureText} />)}
    {expanded && createPortal(<div ref={list} role="listbox" aria-label={label} id={id + "-list"}
      style={position} className="model-picker-popover nowheel nodrag"
      onPointerDown={event => event.stopPropagation()}
      onMouseDown={event => event.preventDefault()} onWheel={event => event.stopPropagation()}>
      {[...groups].map(([provider, entries]) => <div key={provider} role="group" aria-label={provider}>
        <div className="model-picker-group" aria-hidden>{provider}</div>
        {entries.map(model => {
          const entry = getImageModelCatalogEntry(model);
          const state = imageModelStatus(entry);
          const hint = state && t(`modelPicker.${state}`, {
            date: entry.shutdownDate,
            defaultValue: state === "shutdown" ? "Shutdown {{date}}" : state === "deprecated" ? "Deprecated" : "Custom gateway only",
          });
          return <button key={model} type="button" tabIndex={-1} role="option" id={id + model}
          title={hint || undefined} aria-description={hint || undefined}
          aria-selected={selected?.model === model} className="model-picker-option" data-active={model === active}
          onClick={event => { event.stopPropagation(); choose(model); }}>
          <span>{modelName(model)}{hint && <small aria-hidden="true" className="ml-2 text-muted">{hint}</small>}</span>
          {selected?.model === model && <Check size={15} aria-hidden />}
        </button>;
        })}
      </div>)}
    </div>, document.body)}
  </div>;
}
