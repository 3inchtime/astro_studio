import { PanelLeftOpen } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLayoutContext } from "../layout/AppLayout";
import { IconButton } from "../common/IconButton";

export default function ProjectContextToggle() {
  const { t } = useTranslation();
  const { toggleContextSidebar, contextSidebarCollapsed, activeWorkspaceDrawer } = useLayoutContext();
  if (!toggleContextSidebar) return null;
  return (
    <IconButton
      icon={PanelLeftOpen}
      label={t("studio.openSidebar", { defaultValue: "Open sidebar" })}
      aria-controls="workspace-sidebar"
      aria-expanded={!contextSidebarCollapsed || activeWorkspaceDrawer === "context"}
      className={`studio-control-subtle -ml-2 ${contextSidebarCollapsed ? "" : "min-[960px]:hidden"}`}
      onClick={toggleContextSidebar}
    />
  );
}
