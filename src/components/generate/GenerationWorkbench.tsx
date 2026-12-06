import { ArrowUpLeft, PanelsTopLeft, Images, PanelLeftOpen, PanelRightClose, Settings2, Waypoints } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { ROUTES } from "../../app/routes/contracts";
import type { GenerationMode } from "../../features/generation/useGenerationMode";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useLayoutContext } from "../layout/AppLayout";

/** A stable portal host keeps parameter drafts mounted through responsive changes. */
export default function GenerationWorkbench({
  children,
  mode = "traditional",
  onModeChange,
  onOpenDesign,
}: {
  mode?: GenerationMode;
  onOpenDesign?: () => void;
  onModeChange?: (mode: GenerationMode) => void;
  children: (
    parametersTarget: HTMLElement | null,
    drawerOpen: boolean,
  ) => ReactNode;
}) {
  const { t } = useTranslation();
  const { projectId } = useParams();
  const {
    activeWorkspaceDrawer,
    setWorkspaceDrawer,
    toggleContextSidebar,
    contextSidebarCollapsed,
  } = useLayoutContext();
  const [localDrawer, setLocalDrawer] = useState(false);
  const [docked, setDocked] = useState(
    () => window.matchMedia("(min-width: 1200px)").matches,
  );
  const focusAfterDock = useRef(false);
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const open =
    mode === "traditional" && !docked &&
    (setWorkspaceDrawer ? activeWorkspaceDrawer === "parameters" : localDrawer);
  const close = () => {
    setLocalDrawer(false);
    setWorkspaceDrawer?.(null);
  };
  const toggle = () => {
    setLocalDrawer(!open);
    setWorkspaceDrawer?.(open ? null : "parameters");
  };
  const panelRef = useDialogFocus({ open, onClose: close });
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1200px)");
    const update = () => {
      focusAfterDock.current =
        media.matches && !!panelRef.current?.contains(document.activeElement);
      setDocked(media.matches);
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (docked) {
      setLocalDrawer(false);
      if (activeWorkspaceDrawer === "parameters") setWorkspaceDrawer?.(null);
    }
  }, [docked, activeWorkspaceDrawer, setWorkspaceDrawer]);
  useEffect(() => {
    if (docked && focusAfterDock.current) {
      focusAfterDock.current = false;
      (
        target?.querySelector<HTMLElement>(
          "select:not(:disabled), input:not(:disabled), summary, button:not(:disabled)",
        ) ?? panelRef.current
      )?.focus();
    }
  }, [docked, target, panelRef]);
  return (
    <div className="generation-workbench relative flex h-full min-h-0 min-w-0">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="generation-tools">
          <div className="flex min-w-0 items-center gap-2">
            {toggleContextSidebar && (
              <IconButton
                icon={PanelLeftOpen}
                label={t("studio.openSidebar", {
                  defaultValue: "Open sidebar",
                })}
                aria-controls="workspace-sidebar"
                aria-expanded={activeWorkspaceDrawer === "context"}
                className={`studio-control-subtle focus-ring rounded-lg p-2 ${contextSidebarCollapsed ? "" : "min-[1440px]:hidden"}`}
                onClick={toggleContextSidebar}
              />
            )}
            {projectId && <Link
              to={ROUTES.projectHome(projectId)}
              aria-label={t("studio.project.title")}
              title={t("studio.project.title")}
              className="studio-control-subtle focus-ring grid size-9 shrink-0 place-items-center rounded-full"
            ><ArrowUpLeft size={16} aria-hidden="true" /></Link>}
            <div className="generation-title-group">
              <span className="generation-title-kicker" aria-hidden={!projectId}>{projectId ? t("studio.conversations") : "Astro Studio"}</span>
              <h1 className="generation-title">{t("nav.generate")}</h1>
            </div>
            {onModeChange && (
              <div role="group" aria-label={t("nodes.modeLabel")} className="generation-modes">
                {(["traditional", "nodes"] as const).map((value) => {
                  const active = mode === value;
                  const Icon = value === "nodes" ? Waypoints : Images;
                  const label = t(value === "nodes" ? "nodes.nodeMode" : "nodes.traditional");
                  return (
                    <button type="button" aria-label={label} title={label}
                      key={value}
                      aria-pressed={active}
                      onClick={() => {
                        close();
                        onModeChange(value);
                      }}
                      className="generation-mode focus-ring"
                    >
                      <Icon size={16} aria-hidden />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {onOpenDesign && (
              <IconButton
                icon={PanelsTopLeft}
                label={t("promoLayout.workspace")}
                onClick={onOpenDesign}
                className="generation-design-link focus-ring inline-flex min-h-8 items-center gap-1.5 rounded px-2 text-xs font-medium"
              />
            )}
          {mode === "traditional" && (
            <IconButton
              icon={Settings2}
              label={t("generate.parametersLabel")}
              className="studio-control-subtle focus-ring inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-xs min-[1200px]:hidden"
              aria-expanded={open}
              aria-controls="generation-parameters"
              onClick={toggle}
            />
          )}
          </div>
        </div>
        {children(target, open || activeWorkspaceDrawer === "context")}
      </section>
      {open && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-30 bg-black/25"
          onClick={close}
        />
      )}
      {mode === "traditional" && <aside
        ref={panelRef}
        id="generation-parameters"
        role={open ? "dialog" : "complementary"}
        aria-modal={open || undefined}
        aria-label={t("generate.parametersLabel")}
        tabIndex={-1}
        className={`${docked || open ? "flex" : "hidden"} ${docked ? "relative" : "absolute inset-y-0 right-0 z-40 shadow-float"} w-[272px] max-w-full shrink-0 flex-col border-l border-border-subtle bg-surface`}
      >
        <div className="proof-inspector-heading flex shrink-0 items-center justify-between px-4">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold">
            <Settings2 size={16} aria-hidden className="text-muted" />
            {t("generate.parametersLabel")}
          </h2>
          {open && (
            <IconButton
              icon={PanelRightClose}
              label={t("studio.closeParameters", {
                defaultValue: "Close parameters",
              })}
              className="studio-control-subtle focus-ring rounded-lg p-2"
              onClick={close}
            />
          )}
        </div>
        <div ref={setTarget} className="min-h-0 flex-1 overflow-y-auto" />
      </aside>}
    </div>
  );
}
