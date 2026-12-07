import type { TFunction } from "i18next";

export function trashDeletionError(error: unknown, t: TFunction): string {
  const message = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  const prefix = "Asset is still in use:";
  if (message.startsWith(prefix)) {
    return [t("trash.assetInUse"), message.slice(prefix.length).trim()].filter(Boolean).join("\n");
  }
  return message || t("studio.collection.actionError", { defaultValue: "The change could not be saved. Please try again." });
}
