import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toAssetUrl } from "../../lib/api";
import type { GenerationResult } from "../../types";

export default function ProofCaption({ row, detailId, hover }: { row: GenerationResult; detailId: string; hover: boolean }) {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const img = row.images[0];
  function hide() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setPosition(null);
  }
  useEffect(() => {
    if (!hover) hide();
    return () => { if (timer.current !== null) clearTimeout(timer.current); };
  }, [hover]);
  useEffect(() => {
    if (!position) return;
    function onKey(event: KeyboardEvent) { if (event.key === "Escape") hide(); }
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", onKey);
    };
  }, [position]);
  return <label htmlFor={detailId} className="proof-print-caption"
    onPointerEnter={event => {
      if (!hover || event.pointerType !== "mouse") return;
      const anchor = event.currentTarget;
      timer.current = setTimeout(() => {
        const rect = anchor.getBoundingClientRect();
        const width = Math.min(272, window.innerWidth - 16);
        const height = Math.min(184, window.innerHeight - 16);
        setPosition({
          left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
          top: Math.max(8, Math.min(rect.top >= height + 12 ? rect.top - height - 6 : rect.bottom + 6, window.innerHeight - height - 8)),
        });
      }, 400);
    }}
    onPointerLeave={hide} onPointerDown={hide}>
    <span className="block truncate text-sm font-medium">{row.generation.prompt}</span>
    <span className="proof-print-meta"><span className="truncate">{row.generation.engine}</span>
      <span>{img.width > 0 && img.height > 0 ? `${img.width} × ${img.height}` : row.generation.size}</span>
    </span>
    {hover && position && createPortal(<div className="proof-hover-preview" aria-hidden style={position}>
      <img src={toAssetUrl(img.file_path)} alt="" />
    </div>, document.body)}
  </label>;
}
