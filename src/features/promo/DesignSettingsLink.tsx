import { Settings } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { flushCanvasSaves } from "../../lib/canvas/persistence";

export function DesignSettingsLink({
  href,
  className,
  label,
  run,
}: {
  href: string;
  className?: string;
  label: string;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const navigate = useNavigate();
  return (
    <Link
      className={className}
      to={href}
      onClick={(e) => {
        e.preventDefault();
        void run(async () => {
          await flushCanvasSaves();
          navigate(href);
        });
      }} title={label} aria-label={label}
    ><Settings size={17} aria-hidden="true" /></Link>
  );
}
