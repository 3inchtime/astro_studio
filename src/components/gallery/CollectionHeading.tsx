import type { ReactNode } from "react";
import "./collections.css";

interface Props {
  title: string;
  total?: number;
  subtitle?: ReactNode;
  actions?: ReactNode;
  navigation?: ReactNode;
  leading?: ReactNode;
  section?: boolean;
}

export default function CollectionHeading({ title, total, subtitle, actions, leading, navigation, section = false }: Props) {
  const Heading = section ? "h2" : "h1";

  return (
    <header className={section ? "proof-heading proof-heading-section" : "proof-heading"}>
      <div className="proof-heading-intro">
        {leading}
        <div className="min-w-0">
          {!section && <span aria-hidden="true" className="proof-heading-kicker">Astro Studio</span>}
          <div className="flex min-w-0 items-baseline gap-3">
            <Heading className={section ? "text-base font-medium" : "text-[20px] font-semibold"}>{title}</Heading>
            {total !== undefined && total > 0 && <span className="proof-count">{total}</span>}
          </div>
          {subtitle && <div className="proof-heading-note">{subtitle}</div>}
        </div>
      </div>
      {navigation}
      {actions && <div className="proof-heading-actions">{actions}</div>}
    </header>
  );
}
