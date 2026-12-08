import "./ProjectHomeEditorial.css";
import { IconButton } from "../components/common/IconButton";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Image as ImageIcon,
  FolderOpen,
  MessageSquare,
  MoreHorizontal,
  Pin,
  Plus,
  Clock3,
  Folders,
  Images,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  archiveProject,
  createProject,
  deleteProject,
  getProjects,
  pinProject,
  renameProject,
  searchGenerations,
  toAssetUrl,
  unpinProject,
} from "../lib/api";
import type { Project } from "../types";
import CollectionHeading from "../components/gallery/CollectionHeading";
import EmptyCollectionState from "../components/gallery/EmptyCollectionState";
import CollectionStatus from "../components/gallery/CollectionStatus";
import ProjectActionsMenu from "../components/projects/ProjectActionsMenu";
import ProjectContextToggle from "../components/projects/ProjectContextToggle";
import ProjectMark from "../components/projects/ProjectMark";
import ProjectNameDialog from "../components/projects/ProjectNameDialog";
import ConfirmDialog from "../components/common/ConfirmDialog";
import { formatConversationTime } from "../lib/utils";
import { ROUTES } from "../app/routes/contracts";

type Filter = "all" | "pinned" | "mostImages" | "recent";
const filterIcons = { all: Folders, pinned: Pin, mostImages: Images, recent: Clock3 };

interface ProjectWithImages extends Project {
  previewImages: string[];
}

export default function ProjectsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ProjectWithImages[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Project action state
  const [actionProjectId, setActionProjectId] = useState<string | null>(null);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [renameLoading, setRenameLoading] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState(false);

  const [reloadVersion, setReloadVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    getProjects(false)
      .then(async (items) => {
        const filtered = items.filter((p) => p.id !== "default");
        // Fetch preview images for each project
        const withImages = await Promise.all(
          filtered.map(async (project) => {
            try {
              const result = await searchGenerations(
                undefined,
                1,
                false,
                {},
                project.id,
              );
              const paths = result.generations
                .flatMap((g) => g.images)
                .slice(0, 3)
                .map((img) => img.thumbnail_path || img.file_path);
              return { ...project, previewImages: paths };
            } catch {
              return { ...project, previewImages: [] };
            }
          }),
        );
        if (cancelled) return;
        setProjects(withImages);
        setLoadError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setProjects([]);
        setLoadError(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reloadVersion]);

  const filteredProjects = useMemo(() => {
    let list = [...projects];

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }

    // Filter
    switch (filter) {
      case "pinned":
        list = list.filter((p) => p.pinned_at);
        break;
      case "mostImages":
        list.sort((a, b) => b.image_count - a.image_count);
        break;
      case "recent":
        list.sort(
          (a, b) =>
            new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
        );
        break;
      case "all":
      default:
        // Pinned first, then by updated_at
        list.sort((a, b) => {
          if (a.pinned_at && !b.pinned_at) return -1;
          if (!a.pinned_at && b.pinned_at) return 1;
          return (
            new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
          );
        });
        break;
    }

    return list;
  }, [projects, filter, searchQuery]);

  const stats = useMemo(() => {
    const totalImages = projects.reduce((sum, p) => sum + p.image_count, 0);
    const totalChats = projects.reduce(
      (sum, p) => sum + p.conversation_count,
      0,
    );
    return { totalProjects: projects.length, totalImages, totalChats };
  }, [projects]);

  async function handleCreateProject(name: string) {
    setCreateLoading(true);
    setCreateError(null);
    try {
      const project = await createProject(name);
      setCreateDialogOpen(false);
      navigate(ROUTES.projectHome(project.id));
    } catch {
      setCreateError(t("projectDialog.createError"));
    } finally {
      setCreateLoading(false);
    }
  }

  const actionProject = projects.find((p) => p.id === actionProjectId) ?? null;

  async function handleRenameProject(name: string) {
    if (!actionProject) return;
    if (name === actionProject.name) {
      setRenameDialogOpen(false);
      setRenameError(null);
      return;
    }
    setRenameLoading(true);
    setRenameError(null);
    try {
      await renameProject(actionProject.id, name);
      setRenameDialogOpen(false);
      setProjects((prev) =>
        prev.map((p) => (p.id === actionProject.id ? { ...p, name } : p)),
      );
    } catch {
      setRenameError(t("projectDialog.renameError"));
    } finally {
      setRenameLoading(false);
    }
  }

  async function handleTogglePin(
    project: ProjectWithImages | null = actionProject,
  ) {
    if (!project || actionPending) return;
    setActionPending(true);
    setActionError(false);
    try {
      if (project.pinned_at) {
        await unpinProject(project.id);
        setProjects((prev) =>
          prev.map((p) =>
            p.id === project.id ? { ...p, pinned_at: null } : p,
          ),
        );
      } else {
        await pinProject(project.id);
        setProjects((prev) =>
          prev.map((p) =>
            p.id === project.id
              ? { ...p, pinned_at: new Date().toISOString() }
              : p,
          ),
        );
      }
    } catch {
      setActionError(true);
    } finally {
      setActionPending(false);
      setActionProjectId(null);
    }
  }

  async function handleArchive(
    project: ProjectWithImages | null = actionProject,
  ) {
    if (!project || actionPending) return;
    setActionPending(true);
    setActionError(false);
    try {
      await archiveProject(project.id);
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
    } catch {
      setActionError(true);
    } finally {
      setActionPending(false);
      setActionProjectId(null);
    }
  }

  async function handleDeleteProject() {
    if (!actionProject) return;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await deleteProject(actionProject.id);
      setDeleteDialogOpen(false);
      setProjects((prev) => prev.filter((p) => p.id !== actionProject.id));
      setActionProjectId(null);
    } catch {
      setDeleteError(t("projects.deleteError"));
    } finally {
      setDeleteLoading(false);
    }
  }

  const newProjectButton = (
    <IconButton showLabel
      type="button"
      onClick={() => {
        setCreateError(null);
        setCreateDialogOpen(true);
      }}
      className="studio-control-primary proof-create focus-ring"
      icon={Plus}
      label={t("sidebar.newProject")}
    />
  );

  return (
    <div className="proof-page projects-directory flex h-full min-h-0 flex-col overflow-hidden">
      <CollectionHeading
        title={t("studio.project.title", { defaultValue: "Projects" })}
        leading={<ProjectContextToggle />}
        actions={newProjectButton}
      />
      {projects.length > 0 && (
        <dl className="project-totals">
          {([
            [Folders, "nav.projects", stats.totalProjects],
            [Images, "favorites.imagesTab", stats.totalImages],
            [MessageSquare, "studio.conversations", stats.totalChats],
          ] as const).map(([Icon, key, count]) => (
            <div key={key}>
              <dt><Icon size={15} aria-hidden="true" />{t(key)}</dt>
              <dd>{count.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="proof-tools flex flex-wrap items-center">
        <div className="proof-tabs">
          {(["all", "pinned", "mostImages", "recent"] as Filter[]).map((f) => (
            <IconButton
              key={f}
              showLabel={filter === f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className="focus-ring"
              icon={filterIcons[f]}
              label={t(`projects.filter.${f}`)}
            />
          ))}
        </div>
        <label className="proof-search project-search">
          <Search size={15} />
          <input
            aria-label={t("projects.searchPlaceholder")} value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={t("projects.searchPlaceholder")} className="studio-input focus-ring"
          />
        </label>
      </div>

      {actionError && <p role="alert" className="mx-6 mt-3 rounded-lg border border-error/20 bg-surface px-3 py-2 text-sm text-error">{t("studio.project.actionFailed", { defaultValue: "Could not update this project. Try the action again." })}</p>}

      {/* Content */}
      <div className="proof-scroll">
        {loading || loadError ? (
          <CollectionStatus errorTitle={t("projects.loadError")} loading={loading} error={loadError} onRetry={() => setReloadVersion((value) => value + 1)} />
        ) : filteredProjects.length === 0 ? (
          <EmptyCollectionState
            icon={FolderOpen}
            title={searchQuery || filter === "pinned" ? t("projects.noResults") : t("projects.emptyTitle")}
            subtitle={searchQuery ? t("projects.noResultsHint") : filter === "pinned" ? undefined : t("projects.emptyHint")}
            action={searchQuery || filter === "pinned" ? <IconButton
              type="button"
              className="proof-reset focus-ring"
              onClick={() => {
                setSearchQuery("");
                setFilter("all");
              }}
              icon={RotateCcw}
              label={t("gallery.resetFilters")}
            /> : newProjectButton}
          />
        ) : (
          <div className="project-sheet-grid">
            {filteredProjects.map((project, projectIndex) => (
              <ProjectCard
                key={project.id}
                project={project}
                first={projectIndex === 0}
                busy={actionPending}
                onOpen={() => navigate(ROUTES.projectHome(project.id))}
                onAction={(action) => {
                  setActionProjectId(project.id);
                  if (action === "rename") {
                    setRenameError(null);
                    setRenameDialogOpen(true);
                  } else if (action === "delete") {
                    setDeleteError(null);
                    setDeleteDialogOpen(true);
                  } else if (action === "pin") {
                    void handleTogglePin(project);
                  } else if (action === "archive") {
                    void handleArchive(project);
                  }
                }}
                t={t}
              />
            ))}
          </div>
        )}
      </div>

      {/* Dialogs */}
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
      <ProjectNameDialog
        open={renameDialogOpen}
        title={t("projectDialog.renameTitle")}
        label={t("projectDialog.nameLabel")}
        initialName={actionProject?.name ?? ""}
        submitLabel={t("projectDialog.renameSubmit")}
        cancelLabel={t("projectDialog.cancel")}
        requiredMessage={t("projectDialog.nameRequired")}
        error={renameError}
        loading={renameLoading}
        onSubmit={(name) => void handleRenameProject(name)}
        onCancel={() => {
          if (!renameLoading) {
            setRenameDialogOpen(false);
            setRenameError(null);
          }
        }}
      />
      <ConfirmDialog
        open={deleteDialogOpen}
        title={t("projects.deleteConfirm")}
        confirmLabel={t("projects.deleteConfirmAction")}
        cancelLabel={t("projects.deleteCancel")}
        loading={deleteLoading}
        error={deleteError}
        onConfirm={() => void handleDeleteProject()}
        onCancel={() => {
          if (!deleteLoading) {
            setDeleteDialogOpen(false);
          }
        }}
      />
    </div>
  );
}

/* ============================================================
   Project Card Component
   ============================================================ */

interface ProjectCardProps {
  first: boolean;
  project: ProjectWithImages;
  busy: boolean;
  onOpen: () => void;
  onAction: (action: "rename" | "pin" | "archive" | "delete") => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}

function ProjectCard({
  first,
  project,
  busy,
  onOpen,
  onAction,
  t,
}: ProjectCardProps) {
  const [showActions, setShowActions] = useState(false);
  const [menuAbove, setMenuAbove] = useState(false);
  const actionsContainerRef = useRef<HTMLDivElement>(null);
  const actionsTriggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!showActions) return;
    const dismissOutside = (event: PointerEvent) => {
      if (!actionsContainerRef.current?.contains(event.target as Node)) setShowActions(false);
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setShowActions(false);
      actionsTriggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [showActions]);

  function toggleActions() {
    if (!showActions && actionsTriggerRef.current) {
      const trigger = actionsTriggerRef.current;
      const bounds = trigger.closest(".proof-scroll")?.getBoundingClientRect();
      const rect = trigger.getBoundingClientRect();
      const below = (bounds?.bottom ?? window.innerHeight) - rect.bottom;
      const above = rect.top - (bounds?.top ?? 0);
      setMenuAbove(above > below);
    }
    setShowActions(open => !open);
  }

  const images = project.previewImages;
  function runAction(action: Parameters<ProjectCardProps["onAction"]>[0]) {
    setShowActions(false);
    onAction(action);
  }

  return (
    <article className="studio-card project-sheet group relative">
      <div className="project-sheet-open relative">
        <button
          type="button"
          onClick={onOpen}
          aria-label={project.name}
          title={project.name}
          className="focus-ring grid shrink-0 place-items-center rounded-sm after:absolute after:inset-0"
        >
          <span className="project-contact" data-frames={images.length}>
            {images.length ? (
              images.map((path, index) => (
                <img key={index} src={toAssetUrl(path)} alt="" loading={first && index === 0 ? "eager" : "lazy"} fetchPriority={first && index === 0 ? "high" : "auto"} decoding="async" />
              ))
            ) : (
              <span className="project-no-images" title={t("projects.noImages")}>
                <ProjectMark project={project} />
              </span>
            )}
          </span>
        </button>
        <div className="project-sheet-caption">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-lg font-semibold text-foreground">
              {project.name}
            </span>
            {project.pinned_at && (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs text-primary">
                <Pin size={12} />
                {t("projects.pinned")}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <ImageIcon size={13} />
              <span className="tabular-nums">{project.image_count}</span>
              {t("projects.stats.images")}
            </span>
            <span className="flex items-center gap-1.5">
              <MessageSquare size={13} />
              <span className="tabular-nums">{project.conversation_count}</span>
              {t("projects.stats.chats")}
            </span>
          </div>
        </div>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2 px-4 pb-3 pt-2">
        <time dateTime={project.updated_at} className="min-w-0 truncate text-xs text-muted">{t("studio.project.updated", { defaultValue: "Updated {{date}}", date: formatConversationTime(project.updated_at) })}</time>
        <div ref={actionsContainerRef} className="relative shrink-0">
          <button
            ref={actionsTriggerRef}
            type="button"
            onClick={toggleActions}
            disabled={busy}
            aria-label={t("projects.manage")}
            title={t("projects.manage")}
            aria-expanded={showActions}
            className="focus-ring flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors duration-[140ms] hover:bg-subtle hover:text-foreground disabled:opacity-50"
          >
            <MoreHorizontal size={17} />
          </button>
          <ProjectActionsMenu
            placement={menuAbove ? "above" : "below"}
            open={showActions}
            pinned={Boolean(project.pinned_at)}
            disabled={busy}
            onRename={() => runAction("rename")}
            onPin={() => runAction("pin")}
            onUnpin={() => runAction("pin")}
            onArchive={() => runAction("archive")}
            onDelete={() => runAction("delete")}
          />
        </div>
      </div>
    </article>
  );
}
