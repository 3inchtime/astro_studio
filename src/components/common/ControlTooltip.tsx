import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Portal placement keeps keyboard and hover names clear of scrolling panels. */
export default function ControlTooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; side: boolean } | null>(null);
  useEffect(() => {
    let target: HTMLElement | null = null;
    const hide = () => { target = null; setTip(null); };
    const show = (event: Event) => {
      const node = event.target instanceof Element ? event.target.closest<HTMLElement>("button[aria-label], a[aria-label], summary[aria-label]") : null;
      if (!node || node.matches(":disabled") || (node.innerText ?? node.textContent ?? "").trim()) { hide(); return; }
      const text = node.getAttribute("title") || node.getAttribute("aria-label");
      if (!text) return;
      target = node;
      const rect = node.getBoundingClientRect();
      const side = !!node.closest(".studio-nav-rail");
      setTip({ text, side, x: side ? rect.right + 12 : Math.max(148, Math.min(innerWidth - 148, rect.left + rect.width / 2)), y: side ? rect.top + rect.height / 2 : rect.top > 64 ? rect.top - 8 : rect.bottom + 40 });
    };
    const leave = (event: Event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (target && next instanceof Node && target.contains(next)) return;
      hide();
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    document.addEventListener("pointerover", show);
    document.addEventListener("focusin", show);
    document.addEventListener("pointerout", leave);
    document.addEventListener("focusout", leave);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", hide);
    document.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", show);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("focusout", leave);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", hide);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);
  return tip && createPortal(<div role="tooltip" className="studio-control-tooltip" style={{ left: tip.x, top: tip.y, transform: tip.side ? "translateY(-50%)" : "translate(-50%, -100%)" }}>{tip.text}</div>, document.body);
}
