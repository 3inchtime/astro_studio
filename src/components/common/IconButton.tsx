import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

type IconButtonProps = Omit<ComponentProps<"button">, "children"> & {
  icon: LucideIcon;
  label: string;
  size?: number;
};

export function IconButton({ icon: Icon, label, size = 17, className, type = "button", ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn("studio-icon-button focus-ring", className)}
      {...props}
    >
      <Icon size={size} strokeWidth={1.75} aria-hidden="true" focusable="false" />
    </button>
  );
}
