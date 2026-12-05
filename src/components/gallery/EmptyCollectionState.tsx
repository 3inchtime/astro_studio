import { useTranslation } from "react-i18next";
import { Image as ImageIcon, Search, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import "./collections.css";

interface EmptyCollectionStateProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  filtered?: boolean;
}

export default function EmptyCollectionState({ title, subtitle, icon = ImageIcon, action, filtered = false }: EmptyCollectionStateProps) {
  const { t } = useTranslation();
  const Icon = filtered ? Search : icon;
  return (
    <div className="proof-empty" role="status">
      <div className="proof-empty-mark" aria-hidden="true"><Icon size={30} strokeWidth={1.25} /></div>
      <div>
        <p className="proof-empty-title">{filtered ? t("sidebar.noResults") : title}</p>
        {!filtered && subtitle && <p className="proof-empty-note">{subtitle}</p>}
        {action}
      </div>
    </div>
  );
}
