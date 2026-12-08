import { Check, ChevronDown, Folder, Folders, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { createProject, getProjects } from "../../lib/api";
import type { Project } from "../../types";
import ProjectMark from "./ProjectMark";
import ProjectNameDialog from "./ProjectNameDialog";

interface Props {
  projectId: string | null;
  onProject: (id: string) => void;
  onDirectory: () => void;
  onUnassigned: () => void;
}

export default function ProjectSwitcher({ projectId, onProject, onDirectory, onUnassigned }: Props) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    let current = true;
    async function refresh() {
      try {
        const rows = await getProjects(false);
        if (current) {
          setProjects(rows.filter(row => row.id !== "default"));
          setLoadError(false);
        }
      } catch {
        if (current) setLoadError(true);
      }
    }
    void refresh();
    window.addEventListener("astro:projects-changed", refresh);
    return () => { current = false; window.removeEventListener("astro:projects-changed", refresh); };
  }, [open, projectId]);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  function choose(action: () => void) {
    setOpen(false);
    trigger.current?.focus();
    action();
  }
  async function save(name: string) {
    setBusy(true);
    try {
      const project = await createProject(name);
      setCreating(false);
      onProject(project.id);
    } catch {
      setCreateError(true);
    } finally {
      setBusy(false);
    }
  }
  const current = projects.find(project => project.id === projectId);
  const name = projectId ? current?.name ?? t("nav.projects") : t("workspace.unassigned");
  return <>
    <div ref={root} className="workspace-switcher" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (open && event.key === "Escape") { event.preventDefault(); choose(() => {}); }
    }}>
      <button ref={trigger} type="button" className="workspace-switch-trigger focus-ring"
        aria-label={t("nav.projects") + " · " + name} aria-expanded={open} aria-controls={open ? "workspace-project-list" : undefined}
        onClick={() => setOpen(value => !value)}>
        {current ? <ProjectMark project={current} /> : <Folder size={16} />}<span>{name}</span><ChevronDown size={14} />
      </button>
      {open && <div id="workspace-project-list" className="workspace-switch-menu">
        <div className="workspace-project-options">
          <button type="button" onClick={() => choose(onUnassigned)}>{t("workspace.unassigned")}{!projectId && <Check size={15} />}</button>
          {loadError && <p role="alert">{t("projects.loadError")}</p>}
          {projects.map(project => <button type="button" key={project.id} onClick={() => choose(() => onProject(project.id))}>
            <ProjectMark project={project} /><span>{project.name}</span>{project.id === projectId && <Check size={15} />}
          </button>)}
        </div>
        <button type="button" onClick={() => choose(() => { setCreateError(false); setCreating(true); })}><Plus size={15} />{t("sidebar.newProject")}</button>
        <button type="button" onClick={() => choose(onDirectory)}><Folders size={15} />{t("sidebar.allProjects")}</button>
      </div>}
    </div>
    <ProjectNameDialog open={creating} title={t("projectDialog.createTitle")} label={t("projectDialog.nameLabel")}
      submitLabel={t("projectDialog.createSubmit")} cancelLabel={t("projectDialog.cancel")} requiredMessage={t("projectDialog.nameRequired")}
      loading={busy} error={createError ? t("projectDialog.createError") : null} onSubmit={save} onCancel={() => setCreating(false)} />
  </>;
}
