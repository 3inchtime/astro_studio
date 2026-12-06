import { ChevronDown, type LucideIcon } from "lucide-react";

export function InspectorSummary({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <summary className="promo-disclosure" aria-label={label} title={label}>
      <Icon size={16} aria-hidden="true" />
      <span>{label}</span>
      <ChevronDown className="promo-disclosure-arrow" size={14} aria-hidden="true" />
    </summary>
  );
}
