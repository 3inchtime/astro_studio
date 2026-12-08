import "./ProjectHomeEditorial.css";
import { IconButton } from "../components/common/IconButton";
import { useCollectionPages } from "../features/collections/useCollectionPages";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { ChevronDown, ArrowRight, MessageSquare, MoreHorizontal, Pin, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  archiveProject,
  deleteProject,
  getProjects,
  getConversations,
  pinProject,
  renameProject,
  toAssetUrl,
  unpinProject,
} from "../lib/api";
import { buildEditSource, savePendingEditSources } from "../lib/editSources";
import { useUIStore, type PreviewSource } from "../lib/store";
import { generationResultToLightboxImages } from "../lib/lightboxImages";
import type {
  Conversation,
  GenerationResult,
  GenerationSearchFilters,
  MessageImage,
  Project,
} from "../types";
import CollectionHeading from "../components/gallery/CollectionHeading";
import CollectionStatus from "../components/gallery/CollectionStatus";
import ProjectImagePanel from "../components/projects/ProjectImagePanel";
import ProjectActionsMenu from "../components/projects/ProjectActionsMenu";
import ProjectContextToggle from "../components/projects/ProjectContextToggle";
import ProjectNameDialog from "../components/projects/ProjectNameDialog";
import ConfirmDialog from "../components/common/ConfirmDialog";
import GenerationDeleteDialog from "../components/gallery/GenerationDeleteDialog";
import GenerationDetailPanel from "../components/gallery/GenerationDetailPanel";
import Lightbox from "../components/lightbox/Lightbox";
import FolderSelector from "../components/favorites/FolderSelector";
import { useLayoutContext } from "../components/layout/AppLayout";
import { ROUTES } from "../app/routes/contracts";

export default function ProjectHomePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { projectId = "" } = useParams();
  const [project, setProject] = useState<Project | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const { contextSidebarCollapsed } = useLayoutContext();
  const [recentOverride, setRecentOpen] = useState<boolean | null>(null);
  const recentOpen = recentOverride ?? contextSidebarCollapsed;
  useEffect(() => setRecentOpen(null), [contextSidebarCollapsed, projectId]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState(false);
  const conversationRequestId = useRef(0);
  const loadConversations = useCallback(async () => {
    const requestId = ++conversationRequestId.current;
    setConversationsLoading(true);
    setConversationsError(false);
    try {
      const items = await getConversations(undefined, projectId, false);
      if (requestId !== conversationRequestId.current) return;
      setConversations(items.filter((item) => item.project_id === projectId && !item.archived_at && !item.deleted_at)
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
        .slice(0, 3));
    } catch {
      if (requestId === conversationRequestId.current) setConversationsError(true);
    } finally {
      if (requestId === conversationRequestId.current) setConversationsLoading(false);
    }
  }, [projectId]);
  const { results, total, page, pageSize, loading: imagesLoading, loadError: imagesError, loadPage, resetResults } = useCollectionPages();
  const [deleteImageTarget, setDeleteImageTarget] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<GenerationResult | null>(
    null,
  );

  // Project action dialogs
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [renameLoading, setRenameLoading] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [projectActionPending, setProjectActionPending] = useState(false);
  const projectActionPendingRef = useRef(false);
  const [projectActionError, setProjectActionError] = useState<string | null>(
    null,
  );
  const [showActions, setShowActions] = useState(false);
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


  const {
    lightbox,
    openLightbox,
    closeLightbox,
    folderSelectorImageId,
    openFolderSelector,
    closeFolderSelector,
  } = useUIStore();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadVersion, setReloadVersion] = useState(0);
  const projectEpoch = useRef(0);
  const activeSearch = useRef<{
    query: string;
    filters: GenerationSearchFilters;
  }>({ query: "", filters: {} });

  const loadImages = useCallback(
    async (
      query: string,
      filters: GenerationSearchFilters,
      nextPage: number,
    ) => {
      if (!projectId) return;
      activeSearch.current = { query, filters };
      if (await loadPage({ kind: "project", projectId, query, filters }, nextPage)) setSelectedImage(null);
    },
    [projectId, loadPage],
  );

  useEffect(() => {
    let cancelled = false;
    projectActionPendingRef.current = false;
    setProjectActionPending(false);
    setProjectActionError(null);
    setRenameDialogOpen(false);
    setRenameLoading(false);
    setRenameError(null);
    setDeleteDialogOpen(false);
    setDeleteLoading(false);
    setDeleteError(null);
    setShowActions(false);
    setLoading(true);
    setLoadError(false);
    setProject(null);
    setDeleteImageTarget(null);
    resetResults();
    setConversations([]);
    void loadConversations();
    setSelectedImage(null);
    getProjects(false)
      .then((items) => {
        if (!cancelled)
          setProject(
            items.find(
              (item) => item.id === projectId && item.id !== "default",
            ) ?? null,
          );
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    void loadImages("", {}, 1);
    return () => {
      cancelled = true;
      conversationRequestId.current++;
      projectEpoch.current++;
    };
  }, [projectId, reloadVersion, loadImages, loadConversations, resetResults]);

  async function handleRenameProject(name: string) {
    if (!project) return;
    if (name === project.name) {
      setRenameDialogOpen(false);
      setRenameError(null);
      return;
    }
    const operationEpoch = projectEpoch.current;
    setRenameLoading(true);
    setRenameError(null);
    try {
      await renameProject(project.id, name);
      if (operationEpoch !== projectEpoch.current) return;
      setRenameDialogOpen(false);
      setProject((current) => (current ? { ...current, name } : current));
    } catch {
      if (operationEpoch !== projectEpoch.current) return;
      setRenameError(t("projectDialog.renameError"));
    } finally {
      if (operationEpoch === projectEpoch.current) {
        setRenameLoading(false);
      }
    }
  }

  async function handlePinProject() {
    if (!project || projectActionPendingRef.current) return;
    const currentProject = project;
    const operationEpoch = projectEpoch.current;
    projectActionPendingRef.current = true;
    setProjectActionPending(true);
    setProjectActionError(null);
    try {
      await pinProject(currentProject.id);
      if (operationEpoch !== projectEpoch.current) return;
      setProject({
        ...currentProject,
        pinned_at: currentProject.pinned_at ?? new Date().toISOString(),
      });
      setShowActions(false);
    } catch {
      if (operationEpoch !== projectEpoch.current) return;
      setProjectActionError(t("projects.actionError"));
    } finally {
      if (operationEpoch === projectEpoch.current) {
        projectActionPendingRef.current = false;
        setProjectActionPending(false);
      }
    }
  }

  async function handleUnpinProject() {
    if (!project || projectActionPendingRef.current) return;
    const currentProject = project;
    const operationEpoch = projectEpoch.current;
    projectActionPendingRef.current = true;
    setProjectActionPending(true);
    setProjectActionError(null);
    try {
      await unpinProject(currentProject.id);
      if (operationEpoch !== projectEpoch.current) return;
      setProject({ ...currentProject, pinned_at: null });
      setShowActions(false);
    } catch {
      if (operationEpoch !== projectEpoch.current) return;
      setProjectActionError(t("projects.actionError"));
    } finally {
      if (operationEpoch === projectEpoch.current) {
        projectActionPendingRef.current = false;
        setProjectActionPending(false);
      }
    }
  }

  async function handleArchiveProject() {
    if (!project || projectActionPendingRef.current) return;
    const operationEpoch = projectEpoch.current;
    projectActionPendingRef.current = true;
    setProjectActionPending(true);
    setProjectActionError(null);
    try {
      await archiveProject(project.id);
      if (operationEpoch !== projectEpoch.current) return;
      setShowActions(false);
      navigate(ROUTES.projects);
    } catch {
      if (operationEpoch !== projectEpoch.current) return;
      setProjectActionError(t("projects.actionError"));
    } finally {
      if (operationEpoch === projectEpoch.current) {
        projectActionPendingRef.current = false;
        setProjectActionPending(false);
      }
    }
  }

  async function handleDeleteProject() {
    if (!project || projectActionPendingRef.current) return;
    const operationEpoch = projectEpoch.current;
    projectActionPendingRef.current = true;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await deleteProject(project.id);
      if (operationEpoch !== projectEpoch.current) return;
      setDeleteDialogOpen(false);
      navigate(ROUTES.projects);
    } catch {
      if (operationEpoch !== projectEpoch.current) return;
      setDeleteError(t("projects.deleteError"));
    } finally {
      if (operationEpoch === projectEpoch.current) {
        projectActionPendingRef.current = false;
        setDeleteLoading(false);
      }
    }
  }

  async function reloadAfterImageDeletion(id: string, epoch: number) {
    if (epoch !== projectEpoch.current) return;
    await loadImages(
      activeSearch.current.query,
      activeSearch.current.filters,
      1,
    );
    if (epoch !== projectEpoch.current) return;
    if (selectedImage?.generation.id === id) setSelectedImage(null);
    if (lightbox?.images.some((image) => image.generationId === id)) {
      closeLightbox();
    }
  }

  const handleEditImage = useCallback(
    (imagePath: string, imageId: string, generationId: string) => {
      savePendingEditSources([
        buildEditSource(imagePath, imageId, generationId),
      ]);
      navigate(ROUTES.projectChat(project!.id));
    },
    [navigate, project],
  );

  const handleEditLightboxImage = useCallback(
    (image: MessageImage) => {
      handleEditImage(image.path, image.imageId, image.generationId);
      closeLightbox();
    },
    [handleEditImage, closeLightbox],
  );

  const openResultLightbox = useCallback(
    (result: GenerationResult, index: number, source?: PreviewSource) => {
      openLightbox(generationResultToLightboxImages(result), index, source);
    },
    [openLightbox],
  );

  function handleFolderSelectorClose() {
    closeFolderSelector();
    void loadImages(
      activeSearch.current.query,
      activeSearch.current.filters,
      page,
    );
  }

  if (loading || loadError) {
    return (
      <div className="p-6">
        <CollectionStatus
          loading={loading}
          error={loadError}
          onRetry={() => setReloadVersion((value) => value + 1)}
        />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-muted">{t("projects.notFound")}</p>
      </div>
    );
  }

  const renderedEpoch = projectEpoch.current;
  const recentTitle = conversations[0]?.title.trim() ?? "";
  const characters = Array.from(recentTitle);
  const shortTitle = characters.length > 12 ? characters.slice(0, 12).join("") + "…" : recentTitle;
  const continueLabel = t("studio.project.continue");
  return (
    <div className="proof-page flex h-full min-w-0 overflow-hidden">
      <div className="project-home flex min-w-0 flex-1 flex-col">
        <CollectionHeading
          leading={<ProjectContextToggle />}
          title={project.name}
          subtitle={<div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {project.pinned_at && <span className="inline-flex items-center gap-1 text-primary"><Pin size={13} />{t("projects.pinned")}</span>}
            <span>{t("studio.project.sessions", { defaultValue: "{{count}} conversations", count: project.conversation_count })}</span>
          </div>}
          actions={<>
            <IconButton showLabel
              onClick={() => navigate(ROUTES.projectChat(project.id, conversations[0]?.id))}
              className="studio-control-primary focus-ring flex h-9 items-center gap-2 rounded-lg px-4 text-sm font-medium"
              icon={ArrowRight}
              label={[continueLabel, shortTitle].filter(Boolean).join(" · ")}
              title={[continueLabel, recentTitle].filter(Boolean).join(" · ")}
              data-control-hint={recentTitle || undefined}
            />
            <div ref={actionsContainerRef} className="relative">
              <button
                ref={actionsTriggerRef}
                aria-expanded={showActions}
                onClick={() => setShowActions((c) => !c)}
                className="focus-ring flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-subtle hover:text-foreground"
                aria-label={t("projects.manage")}
                title={t("projects.manage")}
              >
                <MoreHorizontal size={17} />
              </button>
              <ProjectActionsMenu
                open={showActions}
                pinned={Boolean(project.pinned_at)}
                disabled={projectActionPending}
                onRename={() => { setShowActions(false); setRenameError(null); setRenameDialogOpen(true); }}
                onPin={() => void handlePinProject()}
                onUnpin={() => void handleUnpinProject()}
                onArchive={() => void handleArchiveProject()}
                onDelete={() => { setShowActions(false); setDeleteError(null); setDeleteDialogOpen(true); }}
              />
            </div>
          </>}
        />

        {projectActionError ? (
          <div
            role="alert"
            className="mt-3 rounded-[8px] border border-error/15 bg-surface px-3 py-2 text-xs text-error"
          >
            {projectActionError}
          </div>
        ) : null}
        <div className="project-home-body">
          {/* Image Gallery */}
          <div className="project-home-images">
            <ProjectImagePanel
              inspectedId={selectedImage?.generation.id}
              appliedSearch={activeSearch.current}
              results={results}
              total={total}
              page={page}
              pageSize={pageSize}
              loading={imagesLoading}
              error={imagesError}
              onSearch={loadImages}
              onSelect={setSelectedImage}
              onPreview={openResultLightbox}
              onManageFolders={openFolderSelector}
            />
          </div>
          <section aria-label={t("studio.project.recentConversations", { defaultValue: "Recent conversations" })} className="project-recent">
            <h2 className="text-sm font-semibold text-foreground">
              <button className="project-recent-toggle focus-ring" type="button" aria-expanded={recentOpen}
                aria-controls="project-recent-items" onClick={() => setRecentOpen(!recentOpen)}>
                <MessageSquare size={16} aria-hidden />
                {t("studio.project.recentConversations", { defaultValue: "Recent conversations" })}
                <ChevronDown size={15} aria-hidden />
              </button>
            </h2>
            <div id="project-recent-items" hidden={!recentOpen}>
            {conversationsLoading ? (
              <div role="status" aria-label={t("studio.project.loadingConversations", { defaultValue: "Loading conversations…" })} className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((key) => <div key={key} className="h-16 rounded-lg bg-subtle" />)}
              </div>
            ) : conversationsError ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-error">
                <span>{t("studio.project.conversationsFailed", { defaultValue: "Could not load recent conversations." })}</span>
                <IconButton
                  type="button"
                  onClick={() => void loadConversations()}
                  className="studio-control focus-ring min-h-9 rounded-lg px-3 text-foreground"
                  icon={RotateCcw}
                  label={t("studio.project.retryConversations", { defaultValue: "Retry conversations" })}
                />
              </div>
            ) : conversations.length === 0 ? (
              <p className="text-sm text-muted">{t("projects.emptyConversations")}</p>
            ) : (
              <div className="project-recent-list">
                {conversations.map((conversation, position) => (
                  <div key={conversation.id} className="project-session relative">
                    <button
                      type="button"
                      onClick={() => navigate(ROUTES.projectChat(project.id, conversation.id))}
                      aria-label={conversation.title}
                      title={conversation.title}
                      className="focus-ring grid shrink-0 place-items-center rounded-sm after:absolute after:inset-0"
                    >
                      <span className="project-session-thumb">
                        {conversation.latest_thumbnail ? (
                          <img src={toAssetUrl(conversation.latest_thumbnail)} alt="" loading={position === 0 ? "eager" : "lazy"} />
                        ) : (
                          <MessageSquare size={16} />
                        )}
                      </span>
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {conversation.title}
                      </span>
                      <time dateTime={conversation.updated_at} className="mt-1 block text-xs text-muted">
                        {new Date(conversation.updated_at).toLocaleDateString(
                          i18n.resolvedLanguage ?? i18n.language,
                        )}
                      </time>
                    </span>
                  </div>
                ))}
              </div>
            )}
            </div>
          </section>
        </div>
      </div>

      {/* Slide-in Detail Panel */}
      <AnimatePresence>
        {selectedImage && (
          <GenerationDetailPanel
            result={selectedImage}
            title={t("projects.imagesTitle")}
            onClose={() => setSelectedImage(null)}
            onDelete={setDeleteImageTarget}
            onEditImage={handleEditImage}
            onPreview={(imageIndex, source) =>
              openResultLightbox(selectedImage, imageIndex, source)
            }
            onManageFolders={openFolderSelector}
          />
        )}
      </AnimatePresence>

      {/* Lightbox */}
      <AnimatePresence>
        {lightbox && (
          <Lightbox
            source={lightbox.source}
            images={lightbox.images}
            initialIndex={lightbox.index}
            onClose={closeLightbox}
            onEditImage={handleEditLightboxImage}
            onDelete={setDeleteImageTarget}
          />
        )}
      </AnimatePresence>

      {deleteImageTarget && <GenerationDeleteDialog generationId={deleteImageTarget} onClose={() => setDeleteImageTarget(null)}
        onDeleted={id => void reloadAfterImageDeletion(id, renderedEpoch)} />}
      {/* Folder Selector */}
      {folderSelectorImageId && (
        <FolderSelector
          imageId={folderSelectorImageId}
          onClose={handleFolderSelectorClose}
        />
      )}

      {/* Dialogs */}
      <ProjectNameDialog
        open={renameDialogOpen}
        title={t("projectDialog.renameTitle")}
        label={t("projectDialog.nameLabel")}
        initialName={project.name}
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
