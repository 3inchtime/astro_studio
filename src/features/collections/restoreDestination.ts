import type { TFunction } from "i18next";

export function restoreDestination(destination: [string | null, string | null] | undefined, t: TFunction) {
  const [project, conversation] = destination ?? [];
  const scope = project ? t("library.projectDestination", { name: project }) : t("workspace.unassigned");
  return conversation ? `${scope} / ${t("library.conversationDestination", { name: conversation })}` : scope;
}
