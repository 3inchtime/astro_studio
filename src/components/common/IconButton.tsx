import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

type IconButtonProps = Omit<ComponentProps<"button">, "children"> & {
  icon: LucideIcon;
  label: string;
  size?: number;
  showLabel?: boolean;
};

export function IconButton({ icon: Icon, label, size = 18, showLabel = false, className, type = "button", ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn("studio-icon-button focus-ring", showLabel && "studio-labelled-action", className)}
      {...props}
    >
      <Icon size={size} strokeWidth={1.65} aria-hidden="true" focusable="false" />
      {showLabel && <span>{label}</span>}
    </button>
  );
}
