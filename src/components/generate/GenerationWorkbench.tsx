import { designModeEnabled } from "../../features/promo/designMode";
import { ArrowUpLeft, PanelsTopLeft, Images, PanelLeftOpen, Waypoints } from "lucide-react";
import { IconButton } from "../common/IconButton";
import type { ReactNode } from "react";

import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { ROUTES } from "../../app/routes/contracts";
import type { GenerationMode } from "../../features/generation/useGenerationMode";
import { useLayoutContext } from "../layout/AppLayout";

export default function GenerationWorkbench({
  children,
  mode = "traditional",
  onModeChange,
  onOpenDesign,
}: {
  mode?: GenerationMode;
  onOpenDesign?: () => void;
  onModeChange?: (mode: GenerationMode) => void;
  children: (interactionDisabled: boolean) => ReactNode;
}) {
  const { t } = useTranslation();
  const { projectId } = useParams();
  const {
    activeWorkspaceDrawer, activeConversationTitle,
    toggleContextSidebar,
    contextSidebarCollapsed,
  } = useLayoutContext();
  return (
    <div className="generation-workbench relative flex h-full min-h-0 min-w-0">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="generation-tools">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {toggleContextSidebar && (
              <IconButton
                icon={PanelLeftOpen}
                label={t("studio.openSidebar", {
                  defaultValue: "Open sidebar",
                })}
                aria-controls="workspace-sidebar"
                aria-expanded={!contextSidebarCollapsed || activeWorkspaceDrawer === "context"}
                className={`studio-control-subtle focus-ring rounded-lg p-2 ${contextSidebarCollapsed ? "" : "min-[960px]:hidden"}`}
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
              {projectId && <span className="generation-title-kicker">{t("studio.conversations")}</span>}
              <h1 className="generation-title" title={activeConversationTitle}>{activeConversationTitle || t("nav.generate")}</h1>
            </div>
            {onModeChange && (
              <div role="group" aria-label={t("nodes.modeLabel")} className="generation-modes" data-second={mode === "nodes"}>
                {(["traditional", "nodes"] as const).map((value) => {
                  const active = mode === value;
                  const Icon = value === "nodes" ? Waypoints : Images;
                  const label = t(value === "nodes" ? "nodes.nodeMode" : "nodes.traditional");
                  return (
                    <button type="button" aria-label={label} title={label}
                      key={value}
                      aria-pressed={active}
                      onClick={() => onModeChange(value)}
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
            {designModeEnabled() && onOpenDesign && (
              <IconButton
                icon={PanelsTopLeft}
                label={t("promoLayout.workspace")}
                onClick={onOpenDesign}
                className="generation-design-link focus-ring inline-flex min-h-8 items-center gap-1.5 rounded px-2 text-xs font-medium"
              />
            )}
          </div>
        </div>
        {children(activeWorkspaceDrawer === "context")}
      </section>
    </div>
  );
}
