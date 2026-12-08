import { useEffect, useState } from "react";
import { ArrowUpRight, Search, X, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDialogFocus } from "../../hooks/useDialogFocus";

export interface StudioCommand {
  id: string;
  icon: LucideIcon;
  label: string;
  run: () => void;
}

export default function CommandPalette({ commands, onClose }: { commands: StudioCommand[]; onClose: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const panel = useDialogFocus({ open: true, onClose });
  const matches = commands.filter(cmd => cmd.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const active = matches[index];
  const execute = (cmd: StudioCommand) => {
    onClose();
    cmd.run();
  };
  useEffect(() => {
    panel.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [index, query, panel]);
  return <div className="orbit-command-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="orbit-command" role="dialog" aria-modal="true" aria-label={t("interface.commands")} ref={panel} tabIndex={-1}>
      <div className="orbit-command-input">
        <Search size={19} aria-hidden="true" />
        <input role="combobox" aria-label={t("interface.commands")} placeholder={t("interface.commands")}
          aria-autocomplete="list" aria-expanded="true" aria-controls="studio-command-results"
          aria-activedescendant={active ? "command-" + active.id : undefined}
          data-autofocus value={query} onChange={e => { setQuery(e.target.value); setIndex(0); }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || !matches.length) return;
            if (e.key === "Enter" && active) { e.preventDefault(); execute(active); }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setIndex(value => (value + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
            }
          }} />
        <button type="button" className="studio-icon-button focus-ring" aria-label={t("update.close")} onClick={onClose}><X size={16} /></button>
      </div>
      <div id="studio-command-results" className="orbit-command-list" role="listbox" aria-label={t("interface.commands")}>
        {(["navigation","actions"] as const).map(group => {
          const items = matches.filter(cmd => (cmd.id === "theme" ? "actions" : "navigation") === group);
          if (!items.length) return null;
          const label = t("generationDesign." + group);
          return <div key={group} role="group" aria-label={label}><p className="px-3 pt-2 text-xs text-muted">{label}</p>{items.map(cmd => <button role="option" aria-selected={cmd === active} type="button" tabIndex={-1}
          key={cmd.id} id={"command-" + cmd.id} onMouseDown={e => e.preventDefault()} onClick={() => execute(cmd)}>
          <cmd.icon size={18} aria-hidden="true" /><span>{cmd.label}</span><ArrowUpRight size={15} aria-hidden="true" />
        </button>)}</div>; })}
      </div>
      {!matches.length && <p role="status">{t("interface.noCommands")}</p>}
    </div>
  </div>;
}
