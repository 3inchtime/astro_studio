import { IconButton } from "../common/IconButton";
import { Archive, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

interface ProjectActionsMenuProps {
  open: boolean;
  pinned: boolean;
  disabled?: boolean;
  placement?: "above" | "below";
  onRename: () => void;
  onPin: () => void;
  onUnpin: () => void;
  onArchive: () => void;
  onDelete: () => void;
}

export default function ProjectActionsMenu({
  open,
  pinned,
  disabled = false,
  placement = "below",
  onRename,
  onPin,
  onUnpin,
  onArchive,
  onDelete,
}: ProjectActionsMenuProps) {
  const { t } = useTranslation();

  if (!open) {
    return null;
  }

  const actionClass =
    "justify-start rounded-md text-foreground transition-colors hover:bg-subtle";
  const dangerClass =
    "justify-start rounded-md text-error transition-colors hover:bg-surface";

  return (
    <div className={`studio-floating-panel absolute right-0 z-20 flex w-max max-w-64 flex-col items-stretch gap-0.5 rounded-xl p-1.5 shadow-float ${placement === "above" ? "bottom-full mb-1" : "top-full mt-1"}`}>
      <IconButton showLabel
        type="button"
        className={actionClass}
        onClick={onRename}
        disabled={disabled}
        icon={Pencil}
        label={t("sidebar.rename")}
      />
      {pinned ? (
        <IconButton showLabel
          type="button"
          className={actionClass}
          onClick={onUnpin}
          disabled={disabled}
          icon={PinOff}
          label={t("projects.unpin")}
        />
      ) : (
        <IconButton showLabel
          type="button"
          className={actionClass}
          onClick={onPin}
          disabled={disabled}
          icon={Pin}
          label={t("projects.pin")}
        />
      )}
      <IconButton showLabel
        type="button"
        className={actionClass}
        onClick={onArchive}
        disabled={disabled}
        icon={Archive}
        label={t("sidebar.archive")}
      />
      <IconButton showLabel
        type="button"
        className={dangerClass}
        onClick={onDelete}
        disabled={disabled}
        icon={Trash2}
        label={t("sidebar.delete")}
      />
    </div>
  );
}
