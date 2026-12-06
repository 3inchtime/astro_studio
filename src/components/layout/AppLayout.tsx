import ControlTooltip from "../common/ControlTooltip";
import BackupOperationStatus from "../settings/BackupOperationStatus";
import ExportStatus from "../gallery/ExportStatus";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Folders,
  Bookmark,
  Images,
  PanelsTopLeft,
  ScanText,
  Moon,
  Sun,
  Settings,
  SkipForward,
  Aperture,
  WandSparkles,
  Trash2,
  PanelLeftClose,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../hooks/useTheme";
import { useResizable } from "../../hooks/useResizable";
import { IconButton } from "../common/IconButton";
import { KeyboardActionHint } from "../common/KeyboardActionHint";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import ConversationList from "../sidebar/ConversationList";
import ProjectsSidebar from "../projects/ProjectsSidebar";
import {
  createConversation,
  checkForUpdate,
  isUpdateSupported,
} from "../../lib/api";
import { getThemeCatalogEntry, getThemeName } from "../../lib/themes";
import { setDesktopTheme } from "../../lib/desktop";
import UpdateDialog from "../common/UpdateDialog";
import type { UpdateMetadata } from "../../lib/api";
import {
  ROUTES,
  MAIN_NAV_ROUTES,
  getRouteContext,
  getRouteLayout,
  shouldHideSidebarForContext,
} from "../../app/routes/contracts";

interface LayoutContextType {
  toggleContextSidebar?: () => void;
  contextSidebarCollapsed?: boolean;
  activeWorkspaceDrawer?: "context" | "parameters" | null;
  setWorkspaceDrawer?: (drawer: "context" | "parameters" | null) => void;
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  refreshConversations: () => void;
  updateSupported: boolean | null;
  checkForUpdates: (options?: {
    silent?: boolean;
  }) => Promise<UpdateMetadata | null>;
}

export const LayoutContext = createContext<LayoutContextType>({
  activeProjectId: null,
  setActiveProjectId: () => {},
  activeConversationId: null,
  setActiveConversationId: () => {},
  refreshConversations: () => {},
  updateSupported: true,
  checkForUpdates: async () => null,
});

export function useLayoutContext() {
  return useContext(LayoutContext);
}

type MainNavKey = (typeof MAIN_NAV_ROUTES)[number]["key"];
const iconByKey: Record<MainNavKey, typeof Aperture> = {
  generate: WandSparkles,
  extract: ScanText,
  canvas: PanelsTopLeft,
  projects: Folders,
  gallery: Images,
  favorites: Bookmark,
};

const navItems = MAIN_NAV_ROUTES.map(({ key, to, labelKey }) => {
  return { key, to, labelKey, icon: iconByKey[key] };
});

const PANEL_CONFIGS = [
  { min: 180, default: 260, max: 400 },
  { min: 400, default: 600, max: null },
];

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const { t } = useTranslation();
  useEffect(() => {
    setDesktopTheme(getThemeCatalogEntry(theme).appearance).catch((error) => {
      console.warn("Could not apply the desktop window theme", error);
    });
  }, [theme]);

  const nextTheme = theme === "pure-light" ? "pure-black" : "pure-light";
  const nextThemeName = getThemeName(getThemeCatalogEntry(nextTheme), t);
  const switchThemeLabel = t("theme.switchTo", { name: nextThemeName });
  const ThemeIcon = nextTheme === "pure-black" ? Moon : Sun;
  const { widths, onHandleDown, setPanelWidth } = useResizable(PANEL_CONFIGS);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 1439px)").matches);
  const [activeWorkspaceDrawer, setWorkspaceDrawer] = useState<"context" | "parameters" | null>(null);
  const sidebarOpen = activeWorkspaceDrawer === "context";
  const setSidebarOpen = (value: boolean | ((open: boolean) => boolean)) => {
    setWorkspaceDrawer(current => (typeof value === "function" ? value(current === "context") : value) ? "context" : null);
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem("astro-sidebar-collapsed-v1") !== "false"; } catch { return false; }
  });
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1439px)");
    const update = () => { setCompact(media.matches); setSidebarOpen(false); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => { setSidebarOpen(false); }, [location.pathname]);
  const toggleSidebar = () => {
    if (compact) setSidebarOpen((open) => !open);
    else setSidebarCollapsed((collapsed) => {
      try { localStorage.setItem("astro-sidebar-collapsed-v1", String(!collapsed)); } catch { /* Session-only preference. */ }
      return !collapsed;
    });
  };
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [conversationRefreshKey, setConversationRefreshKey] = useState(0);
  const [pendingUpdate, setPendingUpdate] = useState<UpdateMetadata | null>(
    null,
  );
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [updateSupported, setUpdateSupported] = useState<boolean | null>(null);

  const routeContext = useMemo(
    () => getRouteContext(location.pathname),
    [location.pathname],
  );
  const layout = getRouteLayout(routeContext.kind);
  const isProjectListRoute = layout.sidebar.type === "projects";
  const isProjectHomeRoute = routeContext.kind === "projectHome";
  const shouldHideSidebar = useMemo(
    () => shouldHideSidebarForContext(routeContext),
    [routeContext],
  );
  const routeProjectId = routeContext.projectId;
  const contextPanelRef = useDialogFocus({ open: compact && sidebarOpen && !shouldHideSidebar, onClose: () => setSidebarOpen(false) });

  const isProjectChatRoute = routeContext.kind === "chat";
  const pendingGenerateConversationId = useMemo(() => {
    const state = location.state as { activateConversationId?: string } | null;
    return typeof state?.activateConversationId === "string"
      ? state.activateConversationId
      : null;
  }, [location.state]);

  // Synchronously derived from route — prevents stale project ID during navigation
  // (e.g. navigating from a project page to /generate would briefly show project
  // conversations before the useEffect clears activeProjectId)
  const sidebarConversationProjectId = useMemo(() => {
    if (layout.sidebar.type === "projects") return null;
    if (layout.sidebar.useProjectFromPath) return routeProjectId;
    if (routeContext.kind === "generate") return null;
    return activeProjectId;
  }, [
    routeContext.kind,
    activeProjectId,
    layout.sidebar.type,
    layout.sidebar.useProjectFromPath,
    routeProjectId,
  ]);

  useEffect(() => {
    // /generate always uses the default project — keep pending launch context.
    if (routeContext.kind === "generate") {
      setActiveProjectId(null);
      setActiveConversationId(pendingGenerateConversationId);
      return;
    }

    if (layout.clearProjectOnEnter) {
      setActiveProjectId(null);
      setActiveConversationId(null);
      return;
    }

    if (isProjectChatRoute && routeProjectId) {
      setActiveProjectId(routeProjectId);
      setActiveConversationId(routeContext.conversationId ?? null);
      return;
    }

    if (layout.sidebar.useProjectFromPath && routeProjectId) {
      setActiveProjectId(routeProjectId);
      if (isProjectHomeRoute) {
        setActiveConversationId(null);
      }
      return;
    }

    setActiveProjectId(null);
  }, [
    routeContext.kind,
    layout.clearProjectOnEnter,
    layout.sidebar.useProjectFromPath,
    routeProjectId,
    isProjectChatRoute,
    isProjectHomeRoute,
    pendingGenerateConversationId,
  ]);

  useEffect(() => {
    let cancelled = false;

    isUpdateSupported()
      .then((supported) => {
        if (cancelled) {
          return;
        }
        setUpdateSupported(supported);
        if (!supported) {
          setPendingUpdate(null);
          setUpdateDialogOpen(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUpdateSupported(false);
          setPendingUpdate(null);
          setUpdateDialogOpen(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const checkForUpdates = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (updateSupported !== true) {
        return null;
      }

      try {
        const update = await checkForUpdate();
        setPendingUpdate(update);
        if (update) {
          setUpdateDialogOpen(true);
        }
        return update;
      } catch (error) {
        if (options.silent) {
          return null;
        }
        throw error;
      }
    },
    [updateSupported],
  );

  // Check for updates on app start (silently)
  useEffect(() => {
    if (updateSupported !== true) {
      return;
    }

    // Delay update check by 5 seconds to avoid impacting startup performance
    const timer = setTimeout(() => {
      void checkForUpdates({ silent: true });
    }, 5000);

    return () => clearTimeout(timer);
  }, [checkForUpdates, updateSupported]);

  const refreshConversations = useCallback(() => {
    setConversationRefreshKey((key) => key + 1);
  }, []);

  const selectConversation = useCallback(
    (id: string) => {
      setActiveConversationId(id);
      if (activeProjectId && activeProjectId !== "default") {
        navigate(ROUTES.projectChat(activeProjectId, id));
      } else {
        navigate(ROUTES.generate, { state: { activateConversationId: id } });
      }
    },
    [navigate, activeProjectId],
  );

  const selectProject = useCallback(
    (id: string | null) => {
      setActiveProjectId(id);
      setActiveConversationId(null);
      navigate(id ? ROUTES.projectHome(id) : ROUTES.projects);
    },
    [navigate],
  );

  const selectCreatedProject = useCallback(
    (id: string) => {
      setActiveProjectId(id);
      setActiveConversationId(null);
      navigate(ROUTES.projectHome(id));
    },
    [navigate],
  );

  const selectInitialConversation = useCallback((id: string) => {
    // A recipe or explicit draft opens its own session; a late sidebar query
    // must not redirect it into the most recent conversation.
    const launch = location.state as { recipeGenerationId?: string; pendingPrompt?: string } | null;
    if (launch?.recipeGenerationId || launch?.pendingPrompt) return;
    setActiveConversationId((current) => current ?? id);
  }, [location.state]);

  const clearActiveConversation = useCallback(() => {
    setActiveConversationId(null);
    if (activeProjectId && activeProjectId !== "default") {
      navigate(ROUTES.projectChat(activeProjectId));
    } else {
      navigate(ROUTES.generate);
    }
  }, [activeProjectId, navigate]);

  const createNewConversation = useCallback(() => {
    createConversation(undefined, activeProjectId)
      .then((conversation) => {
        setActiveProjectId(conversation.project_id);
        setActiveConversationId(conversation.id);
        refreshConversations();
        if (conversation.project_id && conversation.project_id !== "default") {
          navigate(
            ROUTES.projectChat(conversation.project_id, conversation.id),
          );
        } else {
          navigate(ROUTES.generate, { state: { activateConversationId: conversation.id } });
        }
      })
      .catch(() => {
        setActiveConversationId(null);
        if (activeProjectId && activeProjectId !== "default") {
          navigate(
            activeProjectId && activeProjectId !== "default"
              ? ROUTES.projectChat(activeProjectId)
              : ROUTES.generate,
          );
        }
      });
  }, [activeProjectId, navigate, refreshConversations]);

  return (
    <LayoutContext.Provider
      value={{
        toggleContextSidebar: toggleSidebar,
        contextSidebarCollapsed: sidebarCollapsed,
        activeWorkspaceDrawer,
        setWorkspaceDrawer,
        activeProjectId,
        setActiveProjectId,
        activeConversationId,
        setActiveConversationId,
        refreshConversations,
        updateSupported,
        checkForUpdates,
      }}
    >
      <div className="studio-app-shell relative flex h-dvh overflow-hidden bg-background">
        <a
          href="#main-content"
          aria-label={t("studio.skipContent", { defaultValue: "Skip to content" })}
          title={t("studio.skipContent", { defaultValue: "Skip to content" })}
          className="sr-only focus:not-sr-only focus:absolute focus:left-20 focus:top-2 focus:z-[100] focus:rounded-lg focus:bg-surface focus:p-3"
        >
          <SkipForward size={18} aria-hidden="true" />
        </a>
        <header className="studio-nav-rail">
          <div className="studio-brand-row">
            <NavLink to={ROUTES.generate} title="Astro Studio" aria-label="Astro Studio" className="studio-brand focus-ring">
              <span className="studio-brand-mark"><Aperture size={20} aria-hidden="true" /></span>
            </NavLink>
          </div>
          <nav aria-label={t("studio.navigation", { defaultValue: "Main navigation" })} className="studio-destinations">
            {navItems.map(({ key, to, icon: Icon, labelKey }) => (
              <NavLink key={key} to={to} title={t(labelKey)} aria-label={t(labelKey)}
                data-group-start={key === "projects" || undefined} className="studio-nav-item focus-ring">
                <Icon size={18} aria-hidden="true" />
              </NavLink>
            ))}
            <NavLink to={ROUTES.trash} title={t("trash.title")} aria-label={t("trash.title")} className="studio-nav-item focus-ring">
              <Trash2 size={18} aria-hidden="true" />
            </NavLink>
          </nav>
          <div className="studio-preferences">
            <button type="button" className="studio-nav-item focus-ring" title={switchThemeLabel}
              aria-label={switchThemeLabel} onClick={() => setTheme(nextTheme)}>
              <ThemeIcon size={18} aria-hidden="true" />
            </button>
            <NavLink to={ROUTES.settings} title={t("nav.settings")} aria-label={t("nav.settings")} className="studio-nav-item focus-ring">
              <Settings size={18} aria-hidden="true" />
            </NavLink>
          </div>
        </header>
        <div className="studio-workspace-frame relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {!shouldHideSidebar && (
          <>
            {compact && sidebarOpen && <button type="button" aria-label={t("studio.closeSidebar", { defaultValue: "Close sidebar" })} className="studio-modal-backdrop absolute inset-0 z-30" onClick={() => setSidebarOpen(false)} />}
            <aside ref={contextPanelRef} id="workspace-sidebar" role={compact && sidebarOpen ? "dialog" : undefined} aria-modal={compact && sidebarOpen || undefined}
              aria-label={t("studio.sidebar", { defaultValue: "Workspace sidebar" })} tabIndex={-1}
              data-open={sidebarOpen} data-collapsed={!compact && sidebarCollapsed}
              className="studio-context-panel flex shrink-0 flex-col border-r border-border-subtle"
              style={{ "--sidebar-width": `${widths[0]}px` } as React.CSSProperties}>
              <div className="flex h-12 shrink-0 items-center justify-between border-b border-border-subtle px-4">
                <span className="text-xs font-semibold text-muted">{t(isProjectListRoute ? "nav.projects" : "studio.conversations", { defaultValue: "Conversations" })}</span>
                <IconButton icon={PanelLeftClose} label={t("studio.closeSidebar", { defaultValue: "Close sidebar" })} onClick={compact ? () => setSidebarOpen(false) : toggleSidebar} className="studio-control-subtle rounded-lg" />
              </div>
              {isProjectListRoute ? <ProjectsSidebar activeProjectId={activeProjectId} onSelectProject={selectProject} onProjectCreated={selectCreatedProject} /> :
                <ConversationList activeProjectId={sidebarConversationProjectId} activeConversationId={activeConversationId} refreshKey={conversationRefreshKey}
                  onSelectProject={selectProject} onProjectCreated={selectCreatedProject}
                  onSelectConversation={(id) => { selectConversation(id); setSidebarOpen(false); }}
                  onInitialConversation={selectInitialConversation} onClearActiveConversation={clearActiveConversation} onNewConversation={createNewConversation} />}
            </aside>
            {!sidebarCollapsed && <div className="studio-context-resizer z-10 w-1 shrink-0 cursor-col-resize hover:bg-primary/20 focus-visible:bg-primary/20" role="separator" aria-orientation="vertical"
              aria-label={t("studio.resizeSidebar", { defaultValue: "Resize sidebar" })} tabIndex={0} aria-valuemin={180} aria-valuemax={400} aria-valuenow={widths[0]}
              onMouseDown={onHandleDown(0)} onKeyDown={(event) => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); setPanelWidth(0, widths[0] + (event.key === "ArrowRight" ? 20 : -20)); }
                if (event.key === "Home" || event.key === "End") { event.preventDefault(); setPanelWidth(0, event.key === "Home" ? 180 : 400); }
              }} />}
          </>
        )}

        <main
          id="main-content" tabIndex={-1}
          className="studio-main-canvas relative flex min-w-0 flex-1 flex-col overflow-hidden"
        >

          <div
              key={routeContext.pathname}
              className="min-h-0 flex-1"
            >
              <Outlet />
              <ExportStatus />
              <BackupOperationStatus />
          </div>
        </main>
        </div>

        <UpdateDialog
          open={updateDialogOpen}
          update={pendingUpdate}
          onClose={() => setUpdateDialogOpen(false)}
        />
        <ControlTooltip />
        <KeyboardActionHint key={location.pathname} />
      </div>
    </LayoutContext.Provider>
  );
}
