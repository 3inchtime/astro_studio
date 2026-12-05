import { IconButton } from "../common/IconButton";
import { useCallback, useEffect, useState } from "react";
import { Folder, FolderKanban, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { createProject, getProjects } from "../../lib/api";
import type { Project } from "../../types";
import ProjectNameDialog from "./ProjectNameDialog";

interface ProjectsSidebarProps {
  activeProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onProjectCreated: (id: string) => void;
}

export default function ProjectsSidebar({
  activeProjectId,
  onSelectProject,
  onProjectCreated,
}: ProjectsSidebarProps) {
  const { t } = useTranslation();
  const [projects, setProjects] = useState<Project[]>([]);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    const items = await getProjects(false);
    setProjects(items.filter((project) => project.id !== "default"));
  }, []);

  useEffect(() => {
    loadProjects().catch(() => {});
  }, [loadProjects]);

  const handleCreateProject = useCallback(async (name: string) => {
    setCreateLoading(true);
    setCreateError(null);
    try {
      const project = await createProject(name);
      onProjectCreated(project.id);
      setCreateDialogOpen(false);
      loadProjects().catch((error) => {
        console.error(error);
      });
    } catch {
      setCreateError(t("projectDialog.createError"));
    } finally {
      setCreateLoading(false);
    }
  }, [loadProjects, onProjectCreated, t]);

  return (
    <div className="flex h-full flex-col bg-surface">
      <div className="border-b border-border-subtle px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <FolderKanban size={13} strokeWidth={1.8} />
            <span>{t("projects.directory")}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateDialogOpen(true);
            }}
            className="focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-foreground"
            aria-label={t("sidebar.newProject")}
            title={t("sidebar.newProject")}
          >
            <Plus size={16} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        <IconButton
          type="button"
          onClick={() => onSelectProject(null)}
          aria-current={activeProjectId === null ? "page" : undefined}
          className={`mb-1 rounded-[8px] transition-colors ${
            activeProjectId === null
              ? "bg-surface font-medium text-foreground"
              : "text-muted hover:bg-subtle hover:text-foreground"
          }`}
          icon={FolderKanban}
          label={t("projects.directory")}
        />

        <div className="mt-2 space-y-1 border-t border-border-subtle pt-2">
          {projects.map((project) => (
            <div
              key={project.id}
              className={`relative flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-sm transition-colors ${
                activeProjectId === project.id
                  ? "bg-surface font-medium text-foreground"
                  : "text-muted hover:bg-subtle hover:text-foreground"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectProject(project.id)}
                aria-current={activeProjectId === project.id ? "page" : undefined}
                aria-label={project.name}
                title={project.name}
                className="focus-ring grid shrink-0 place-items-center rounded-sm after:absolute after:inset-0"
              >
                <Folder size={14} className="shrink-0 text-muted" aria-hidden="true" />
              </button>
              <span className="truncate">{project.name}</span>
            </div>
          ))}
        </div>
      </div>
      <ProjectNameDialog
        open={createDialogOpen}
        title={t("projectDialog.createTitle")}
        label={t("projectDialog.nameLabel")}
        submitLabel={t("projectDialog.createSubmit")}
        cancelLabel={t("projectDialog.cancel")}
        requiredMessage={t("projectDialog.nameRequired")}
        error={createError}
        loading={createLoading}
        onSubmit={(name) => void handleCreateProject(name)}
        onCancel={() => {
          if (!createLoading) {
            setCreateDialogOpen(false);
            setCreateError(null);
          }
        }}
      />
    </div>
  );
}
