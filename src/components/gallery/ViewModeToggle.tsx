import { GalleryHorizontalEnd, LayoutGrid, Rows3 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { GalleryViewMode } from "../../lib/galleryViewMode";
import { cn } from "../../lib/utils";

interface ViewModeToggleProps {
  value: GalleryViewMode;
  filmstrip?: boolean;
  onChange: (mode: GalleryViewMode) => void;
}

export default function ViewModeToggle({
  value,
  filmstrip,
  onChange,
}: ViewModeToggleProps) {
  const { t } = useTranslation();

  const options: Array<{
    value: GalleryViewMode;
    label: string;
    icon: typeof GalleryHorizontalEnd;
  }> = [
    {
      value: "masonry",
      label: t("gallery.viewModeMasonry"),
      icon: LayoutGrid,
    },
    {
      value: "list",
      label: t("gallery.viewModeList"),
      icon: Rows3,
    },
  ];

  if (filmstrip) options.push({ value: "filmstrip", label: t("collectionDesign.filmstrip"), icon: GalleryHorizontalEnd });

  return (
    <div
      aria-label={t("gallery.viewMode")}
      className="proof-view studio-control flex h-9 shrink-0 items-center rounded-[8px] p-0.5"
      role="group"
    >
      {options.map((option) => {
        const Icon = option.icon;
        const active = value === option.value;

        return (
          <button
            key={option.value}
            type="button"
            aria-label={option.label}
            aria-pressed={active}
            title={option.label}
            onClick={() => onChange(option.value)}
            className={cn(
              "focus-ring flex h-8 w-8 cursor-pointer items-center justify-center rounded-[8px] text-muted transition-colors hover:text-foreground",
              active &&
                "bg-surface text-foreground ",
            )}
          >
            <Icon size={14} strokeWidth={2} />
          </button>
        );
      })}
    </div>
  );
}
