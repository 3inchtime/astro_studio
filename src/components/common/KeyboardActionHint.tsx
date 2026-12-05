import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Native title tooltips cover pointer hover. Show the same hint for keyboard focus.
export function KeyboardActionHint() {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const hint = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleFocus = (event: FocusEvent) => {
      const control = event.target;
      setTarget(control instanceof HTMLElement && control.matches(
        ':is(button,a,summary,[role="button"],[role="tab"],[role="menuitem"]):focus-visible',
      ) && (control.title || control.ariaLabel) ? control : null);
    };
    const hide = () => setTarget(null);
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    document.addEventListener("focusin", handleFocus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("focusin", handleFocus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  useLayoutEffect(() => {
    const bubble = hint.current;
    if (!target || !bubble) return;
    const position = () => {
      if (!target.isConnected) { setTarget(null); return; }
      bubble.textContent = target.title || target.ariaLabel;
      const rect = target.getBoundingClientRect();
      const x = rect.left + (rect.width - bubble.offsetWidth) / 2;
      const y = rect.bottom + 6 + bubble.offsetHeight <= window.innerHeight
        ? rect.bottom + 6 : rect.top - bubble.offsetHeight - 6;
      bubble.style.left = `${Math.max(6, Math.min(x, window.innerWidth - bubble.offsetWidth - 6))}px`;
      bubble.style.top = `${Math.max(6, y)}px`;
    };
    position();
    const observer = new MutationObserver(position);
    observer.observe(target, { attributes: true, attributeFilter: ["aria-label", "title"] });
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
    };
  }, [target]);

  return target && <div ref={hint} className="studio-keyboard-hint" aria-hidden="true" />;
}
