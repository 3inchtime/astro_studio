import { useState, useCallback, useRef, useEffect } from "react";

const STORAGE_KEY = "astro-layout-widths-v2";
interface PanelConfig { min: number; default: number; max: number | null; direction?: 1 | -1 }

export function useResizable(panels: PanelConfig[], storageKey = STORAGE_KEY) {
  const clamp = useCallback((index: number, value: number) => {
    const panel = panels[index];
    return Math.max(panel.min, Math.min(panel.max ?? Infinity, Number.isFinite(value) ? value : panel.default));
  }, [panels]);
  const [widths, setWidths] = useState<number[]>(() => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? (storageKey === STORAGE_KEY ? localStorage.getItem("astro-layout-widths") : null) ?? "null");
      if (Array.isArray(parsed) && parsed.length === panels.length) {
        return parsed.map((value, index) => clamp(index, typeof value === "number" ? value : NaN));
      }
    } catch { /* Unavailable storage should never prevent opening the workspace. */ }
    return panels.map((panel) => panel.default);
  });
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(widths)); } catch { /* Session-only sizing. */ }
  }, [widths, storageKey]);
  const setPanelWidth = useCallback((index: number, width: number) => {
    setWidths((previous) => previous.map((value, i) => i === index ? clamp(index, width) : value));
  }, [clamp]);
  const onHandleDown = useCallback((index: number) => (event: React.MouseEvent) => {
    event.preventDefault();
    stopDrag.current?.();
    const startX = event.clientX;
    const startWidth = widths[index];
    const oldSelection = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    const pointer = "pointerId" in event;
    const move = pointer ? "pointermove" : "mousemove";
    const up = pointer ? "pointerup" : "mouseup";
    const onMove = (next: MouseEvent) => {
      if (pointer && "pointerId" in next && next.pointerId !== event.pointerId) return;
      setPanelWidth(index, startWidth + (next.clientX - startX) * (panels[index].direction ?? 1));
    };
    const onUp = () => {
      document.body.style.userSelect = oldSelection;
      document.removeEventListener(move, onMove);
      document.removeEventListener(up, onUp);
      document.removeEventListener("pointercancel", onUp);
      stopDrag.current = null;
    };
    stopDrag.current = onUp;
    document.addEventListener(move, onMove);
    document.addEventListener(up, onUp);
    if (pointer) document.addEventListener("pointercancel", onUp);
  }, [widths, setPanelWidth, panels]);
  return { widths, onHandleDown, setPanelWidth };
}
