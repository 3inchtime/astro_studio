import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Portal placement keeps keyboard and hover names clear of scrolling panels. */
export default function ControlTooltip() {
  const [tip, setTip] = useState<{ text: string; node: HTMLElement } | null>(null);
  const hint = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bubble = hint.current;
    if (!tip || !bubble) return;
    const rect = tip.node.getBoundingClientRect();
    const above = rect.top - bubble.offsetHeight - 8;
    const side = !!tip.node.closest(".studio-nav-rail") ||
      (above < 8 && !!tip.node.closest(".composer-advanced-heading") && rect.right + 20 + bubble.offsetWidth <= innerWidth);
    const x = side ? rect.right + 12 : rect.left + (rect.width - bubble.offsetWidth) / 2;
    const y = side ? rect.top + (rect.height - bubble.offsetHeight) / 2 : above >= 8 ? above : rect.bottom + 8;
    bubble.style.left = Math.max(8, Math.min(x, innerWidth - bubble.offsetWidth - 8)) + "px";
    bubble.style.top = Math.max(8, Math.min(y, innerHeight - bubble.offsetHeight - 8)) + "px";
  }, [tip]);
  useEffect(() => {
    let target: HTMLElement | null = null;
    const observer = new MutationObserver(() => {
      if (target && (!target.isConnected || target.closest("[hidden], [aria-hidden=true], [inert]"))) hide();
    });
    const hide = () => { observer.disconnect(); target = null; setTip(null); };
    const show = (event: Event) => {
      const node = event.target instanceof Element ? event.target.closest<HTMLElement>(
        ':is(button, a, summary, [role="button"], [role="tab"], [role="menuitem"]):is([aria-label], [title])',
      ) : null;
      if (!node || node.matches(":disabled, details[open] > summary")) { hide(); return; }
      const text = node.dataset.controlHint || node.getAttribute("title") || node.getAttribute("aria-label");
      const visible = (node.innerText ?? node.textContent ?? "").trim();
      if (!text || (visible && !node.dataset.controlHint && (event.type !== "focusin" || visible === text))) {
        hide();
        return;
      }
      target = node;
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "aria-hidden", "inert"] });
      setTip({ text, node });
    };
    const leave = (event: Event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (target && next instanceof Node && target.contains(next)) return;
      hide();
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    const toggle = (event: Event) => {
      if (event.target instanceof HTMLDetailsElement && event.target.open && target?.parentElement === event.target) hide();
    };
    document.addEventListener("toggle", toggle, true);
    document.addEventListener("pointerover", show);
    document.addEventListener("focusin", show);
    document.addEventListener("pointerout", leave);
    document.addEventListener("focusout", leave);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("click", hide, true);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", hide);
    document.addEventListener("scroll", hide, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("toggle", toggle, true);
      document.removeEventListener("pointerover", show);
      document.removeEventListener("focusin", show);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("focusout", leave);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("click", hide, true);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", hide);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);
  return tip && createPortal(<div ref={hint} role="tooltip" className="studio-control-tooltip">{tip.text}</div>, document.body);
}
