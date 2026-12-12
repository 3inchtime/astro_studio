import { useDialogFocus } from "../../hooks/useDialogFocus";
import { IconButton } from "../common/IconButton";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  FolderKanban,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import "./conversationList.css";
import {
  archiveConversation,
  deleteConversation,
  getConversations,
  getProjects,
  moveConversationToProject,
  pinConversation,
  renameConversation,
  toAssetUrl,
  unarchiveConversation,
  unpinConversation,
} from "../../lib/api";
import { formatConversationTime } from "../../lib/utils";
import type { Conversation, Project } from "../../types";
import ProjectNameDialog from "../projects/ProjectNameDialog";
import ConfirmDialog from "../common/ConfirmDialog";
import { ROUTES } from "../../app/routes/contracts";

interface ConversationListProps {
  onHeading?: (heading: { id:string; title:string }) => void;
  activeProjectId: string | null;
  activeConversationId: string | null;
  refreshKey: number;
  onSelectProject: (id: string | null) => void;
  onProjectCreated: (id: string) => void;
  onSelectConversation: (id: string) => void;
  onInitialConversation: (id: string) => void;
  onClearActiveConversation: () => void;
  onNewConversation: () => void;
}

type ActionMenu = { type: "conversation"; id: string } | null;

export default function ConversationList({
  onHeading,
  activeProjectId,
  activeConversationId,
  refreshKey,
  onSelectProject,
  onSelectConversation,
  onInitialConversation,
  onClearActiveConversation,
  onNewConversation,
}: ConversationListProps) {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null | undefined>(undefined);
  const visibleConversations = loadedProjectId === activeProjectId ? conversations : [];
  const [query, setQuery] = useState("");
  const [openMenu, setOpenMenu] = useState<ActionMenu>(null);
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [renameLoading, setRenameLoading] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { t } = useTranslation();

  const loadProjects = useCallback(async () => {
    const items = await getProjects(false);
    setProjects(items);
  }, []);

  const conversationRead = useRef(0);
  const loadConversations = useCallback(
    async (q?: string) => {
      const version = ++conversationRead.current;
      const items = await getConversations(
        q,
        activeProjectId || "default",
        false,
      );
      if (version !== conversationRead.current) return;
      setLoadedProjectId(activeProjectId);
      setConversations(items);
      const current = items.find(item => item.id === activeConversationId);
      if (current) onHeading?.({ id:current.id, title:current.title });
      if (!q && !activeConversationId && items.length > 0) {
        onInitialConversation(items[0].id);
      }
    },
    [activeConversationId, activeProjectId, onInitialConversation, onHeading],
  );

  const loadAll = useCallback(
    async (q?: string) => {
      await Promise.all([loadProjects(), loadConversations(q)]);
    },
    [loadConversations, loadProjects],
  );

  useEffect(() => {
    const timer = query
      ? setTimeout(() => { void loadAll(query).catch(() => {}); }, 300)
      : undefined;
    if (!query) void loadAll().catch(() => {});
    return () => {
      conversationRead.current++;
      clearTimeout(timer);
    };
  }, [query, refreshKey, loadAll]);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === activeProjectId) ?? null,
    [activeProjectId, projects],
  );

  const runConversationAction = useCallback(
    async (conversation: Conversation, action: string) => {
      setOpenMenu(null);
      if (action === "rename") {
        setRenameTarget(conversation);
        setRenameError(null);
        return;
      } else if (action === "pin") {
        await pinConversation(conversation.id);
      } else if (action === "unpin") {
        await unpinConversation(conversation.id);
      } else if (action === "archive") {
        await archiveConversation(conversation.id);
        if (activeConversationId === conversation.id) {
          onSelectProject(activeProjectId);
        }
      } else if (action === "unarchive") {
        await unarchiveConversation(conversation.id);
      } else if (action === "delete") {
        setDeleteTarget(conversation);
        setDeleteError(null);
        return;
      } else if (action.startsWith("move:")) {
        const projectId = action.slice("move:".length);
        await moveConversationToProject(conversation.id, projectId);
        onSelectProject(projectId);
      }
      await loadAll(query);
    },
    [
      activeConversationId,
      activeProjectId,
      loadAll,
      onSelectConversation,
      onSelectProject,
      query,
      t,
    ],
  );

  async function handleRenameConversation(name: string) {
    if (!renameTarget || renameLoading) return;
    setRenameLoading(true);
    setRenameError(null);
    try {
      await renameConversation(renameTarget.id, name);
      setConversations((items) => items.map((item) => item.id === renameTarget.id ? { ...item, title: name } : item));
      setRenameTarget(null);
    } catch {
      setRenameError(t("projects.renameConversationError"));
    } finally {
      setRenameLoading(false);
    }
  }

  const confirmDeleteConversation = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    setDeleteError(null);

    try {
      await deleteConversation(deleteTarget.id);
      if (activeConversationId === deleteTarget.id) {
        onClearActiveConversation();
      }
      setDeleteTarget(null);
      await loadAll(query);
    } catch {
      setDeleteError(t("projects.deleteConversationError"));
    } finally {
      setDeleteLoading(false);
    }
  }, [
    activeConversationId,
    deleteTarget,
    loadAll,
    onClearActiveConversation,
    query,
    t,
  ]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface">
      <div className="space-y-3 px-3 py-4">
        {activeProjectId && selectedProject && (
          <div className="relative flex min-h-8 max-w-full items-center gap-2 rounded-md px-1 text-body-sm text-muted hover:text-foreground">
            <button
              type="button"
              onClick={() => navigate(ROUTES.projects)}
              aria-label={t("projects.backToList")}
              title={t("projects.backToList")}
              className="focus-ring -ml-1 grid size-8 shrink-0 place-items-center rounded-sm after:absolute after:inset-0"
            >
              <ArrowLeft size={15} aria-hidden="true" />
            </button>
            <span className="truncate">{selectedProject.name}</span>
          </div>
        )}
        <IconButton
          type="button"
          onClick={onNewConversation}
          showLabel
          className="conversation-create studio-control-primary w-full"
          icon={Plus}
          label={t("sidebar.newConversation")}
        />
        <div className="conversation-search-field">
          <Search size={14} aria-hidden />
          <input type="search" aria-label={t(activeProjectId ? "library.searchProjectChats" : "sidebar.search")} value={query} onChange={e => setQuery(e.target.value)}
            placeholder={t(activeProjectId ? "library.searchProjectChats" : "sidebar.search")} className="min-w-0 flex-1 bg-transparent text-xs" />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
        {visibleConversations.length === 0 ? (
          <div className="px-2 pt-6 text-center">
            <p className="text-xs text-muted">
              {query ? t("sidebar.noResults") : t("sidebar.noConversations")}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {visibleConversations.map((conv) => (
              <ConversationRow
                key={conv.id}
                conversation={conv}
                active={activeConversationId === conv.id}
                menuOpen={
                  openMenu?.type === "conversation" && openMenu.id === conv.id
                }
                onSelect={() => onSelectConversation(conv.id)}
                onCloseMenu={() => setOpenMenu(null)}
                onToggleMenu={() =>
                  setOpenMenu((current) =>
                    current?.type === "conversation" && current.id === conv.id
                      ? null
                      : { type: "conversation", id: conv.id },
                  )
                }
                onAction={(action) => void runConversationAction(conv, action)}
                projects={projects}
              />
            ))}
          </div>
        )}
      </div>

      <ProjectNameDialog
        open={renameTarget !== null}
        title={t("sidebar.renameConversation")}
        label={t("projectDialog.nameLabel")}
        initialName={renameTarget?.title ?? ""}
        submitLabel={t("projectDialog.renameSubmit")}
        cancelLabel={t("projectDialog.cancel")}
        requiredMessage={t("projectDialog.nameRequired")}
        loading={renameLoading}
        error={renameError}
        onSubmit={(name) => void handleRenameConversation(name)}
        onCancel={() => { if (!renameLoading) setRenameTarget(null); }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={t("sidebar.deleteConversationConfirm")}
        confirmLabel={t("projects.deleteConfirmAction")}
        cancelLabel={t("projects.deleteCancel")}
        loading={deleteLoading}
        error={deleteError}
        onConfirm={() => void confirmDeleteConversation()}
        onCancel={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />
    </div>
  );
}

function ConversationRow({
  conversation,
  active,
  menuOpen,
  onSelect,
  onToggleMenu,
  onCloseMenu,
  onAction,
  projects,
}: {
  conversation: Conversation;
  active: boolean;
  menuOpen: boolean;
  onSelect: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onAction: (action: string) => void;
  projects: Project[];
}) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const rowRef = useDialogFocus({
    open: menuOpen,
    modal: false,
    onClose: () => {
      onCloseMenu();
      triggerRef.current?.focus();
    },
  });

  useEffect(() => {
    if (!menuOpen) return;
    function dismissOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      onCloseMenu();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [menuOpen, onCloseMenu]);


  return (
    <motion.div
      ref={rowRef}
      data-active-conversation={active ? "true" : "false"}
      className={`group relative rounded-xl border transition-colors ${menuOpen ? "z-20" : ""} ${
        active
          ? "border-accent/25 bg-accent/8"
          : "border-transparent hover:bg-subtle"
      }`}
    >
      <div className="relative flex w-full items-center gap-2.5 px-2 py-2 text-left">
        <button
          onClick={onSelect}
          aria-current={active ? "page" : undefined}
          aria-label={conversation.title}
          title={conversation.title}
          className="focus-ring grid shrink-0 place-items-center rounded-sm after:absolute after:inset-0"
        >
          <span className="h-[43px] w-[43px] shrink-0 overflow-hidden rounded-lg bg-subtle">
            {conversation.latest_thumbnail ? (
              <img
                src={toAssetUrl(conversation.latest_thumbnail)}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center">
                <ImageIcon size={14} className="text-muted" />
              </span>
            )}
          </span>
        </button>
        <div className="min-w-0 flex-1 pr-6">
          <div className="flex min-w-0 items-center gap-1.5">
            {conversation.pinned_at && <Pin size={10} className="shrink-0 text-primary" />}
            <p
              className={`truncate text-sm leading-snug transition-colors ${
                active ? "font-semibold text-foreground" : "text-foreground group-hover:text-foreground"
              }`}
            >
              {conversation.title}
            </p>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="text-xs text-muted">
              {formatConversationTime(conversation.latest_generation_at ?? conversation.updated_at)}
            </span>
            {conversation.generation_count > 1 && (
              <span className="rounded-[5px] bg-primary/8 px-1.5 text-xs font-medium text-primary">
                {t("library.generationCount", { count: conversation.generation_count })}
              </span>
            )}
            {conversation.archived_at && (
              <span className="rounded-[4px] bg-muted/10 px-1 text-xs font-medium text-muted">
                {t("sidebar.archived")}
              </span>
            )}
          </div>
        </div>
      </div>
      <button
        type="button"
        ref={triggerRef}
        onClick={(event) => {
          event.stopPropagation();
          if (!menuOpen) event.currentTarget.focus();
          onToggleMenu();
        }}
        className={`conversation-more absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[8px] text-muted transition-opacity hover:bg-subtle hover:text-foreground ${
          menuOpen
            ? "bg-subtle opacity-100"
            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100"
        }`}
        aria-expanded={menuOpen}
        aria-label={t("sidebar.conversationActions")}
        title={t("sidebar.conversationActions")}
      >
        <MoreHorizontal size={14} />
      </button>
      {menuOpen && (
        <ActionPopover panelRef={popoverRef}>
          <ActionButton
            icon={<Pencil size={13} />}
            label={t("sidebar.rename")}
            onClick={() => onAction("rename")}
          />
          <ActionButton
            icon={
              conversation.pinned_at ? <PinOff size={13} /> : <Pin size={13} />
            }
            label={
              conversation.pinned_at ? t("sidebar.unpin") : t("sidebar.pin")
            }
            onClick={() => onAction(conversation.pinned_at ? "unpin" : "pin")}
          />
          <ActionButton
            icon={
              conversation.archived_at ? (
                <ArchiveRestore size={13} />
              ) : (
                <Archive size={13} />
              )
            }
            label={
              conversation.archived_at
                ? t("sidebar.unarchive")
                : t("sidebar.archive")
            }
            onClick={() =>
              onAction(conversation.archived_at ? "unarchive" : "archive")
            }
          />
          <ActionButton
            danger
            icon={<Trash2 size={13} />}
            label={t("sidebar.delete")}
            onClick={() => onAction("delete")}
          />
          {projects.filter((project) => project.id !== conversation.project_id)
            .length > 0 && (
            <>
              <div className="w-full border-t border-border-subtle" />
              <p className="w-full px-1 py-1 text-xs font-medium text-muted">
                {t("sidebar.moveToProject")}
              </p>
              {projects
                .filter((project) => project.id !== conversation.project_id)
                .map((project) => (
                  <div key={project.id} className="relative flex w-full items-center gap-2 rounded-md hover:bg-subtle">
                    <IconButton
                      icon={FolderKanban}
                      label={project.name}
                      className="after:absolute after:inset-0"
                      onClick={() => onAction(`move:${project.id}`)}
                    />
                    <span className="truncate text-xs">{project.name}</span>
                  </div>
                ))}
            </>
          )}
        </ActionPopover>
      )}
    </motion.div>
  );
}

function ActionPopover({ children, panelRef }: { children: ReactNode; panelRef: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={panelRef} className="absolute right-1.5 top-[calc(50%+20px)] z-20 flex w-max max-w-full max-h-60 flex-col gap-1 overflow-y-auto rounded-md border border-border bg-surface p-1 shadow-float">
      {children}
    </div>
  );
}

function ActionButton({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`focus-ring flex min-h-8 items-center gap-2 px-2 text-body-sm rounded-md transition-colors ${
        danger ? "text-error hover:bg-error/8" : "text-foreground hover:bg-subtle hover:text-foreground"
      }`}
    >
      {icon}<span>{label}</span>
    </button>
  );
}
