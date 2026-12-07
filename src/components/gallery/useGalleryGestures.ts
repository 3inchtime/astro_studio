import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

type Point = { x: number; y: number };
type Gesture =
  | { kind: "scroll"; scrollLeft: number }
  | { kind: "marquee"; initial: Set<string>; additive: boolean }
  | { kind: "reorder"; source: string };
type Drag = Gesture & { id: number; start: Point; moved: boolean };

interface Options {
  filmstrip: boolean;
  selecting: boolean;
  selected?: Set<string>;
  onSelect?: (ids: Set<string>) => void;
  onMove?: (id: string, target: string) => void;
}

export function focusRecord(grid: HTMLElement, id: string, selector: string) {
  requestAnimationFrame(() => {
    const row = Array.from(grid.querySelectorAll<HTMLElement>("[data-record-id]")).find(node => node.dataset.recordId === id);
    row?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  });
}

export function useGalleryGestures({ filmstrip, selecting, selected, onSelect, onMove }: Options) {
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [marquee, setMarquee] = useState<DOMRect | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current || !(event.target instanceof Element)) return;
    suppressClick.current = false;
    const target = event.target;
    const handle = target.closest<HTMLElement>("[data-move-handle]");
    const image = target.closest("[data-image-action]");
    let gesture: Gesture;
    if (onMove && handle) {
      gesture = { kind: "reorder", source: handle.dataset.moveHandle! };
    } else if (selecting && onSelect && event.pointerType !== "touch" &&
      (image || !target.closest("button, input, label, [data-stack]"))) {
      gesture = { kind: "marquee", initial: new Set(selected), additive: event.shiftKey || event.metaKey || event.ctrlKey };
    } else if (filmstrip && !selecting && image && event.pointerType === "mouse") {
      gesture = { kind: "scroll", scrollLeft: event.currentTarget.scrollLeft };
    } else return;
    drag.current = { ...gesture, id: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    // Capturing the original target keeps an ordinary release over a thumbnail a click.
    target.setPointerCapture?.(event.pointerId);
  }
  function pointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.start.x;
    const dy = event.clientY - current.start.y;
    if (!current.moved && (current.kind === "scroll" ? Math.abs(dx) : Math.hypot(dx, dy)) < 6) return;
    current.moved = true;
    if (current.kind === "scroll") {
      event.currentTarget.scrollLeft = current.scrollLeft - dx;
    } else if (current.kind === "reorder") {
      const over = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-record-id]");
      setDropTarget(over && event.currentTarget.contains(over) ? over.dataset.recordId! : null);
    } else {
      const grid = event.currentTarget.getBoundingClientRect();
      const viewport = event.currentTarget.closest(".proof-scroll")?.getBoundingClientRect() ?? grid;
      const left = Math.max(grid.left, viewport.left, Math.min(current.start.x, event.clientX));
      const top = Math.max(grid.top, viewport.top, Math.min(current.start.y, event.clientY));
      const right = Math.min(grid.right, viewport.right, Math.max(current.start.x, event.clientX));
      const bottom = Math.min(grid.bottom, viewport.bottom, Math.max(current.start.y, event.clientY));
      const rect = new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
      const ids = current.additive ? new Set(current.initial) : new Set<string>();
      for (const node of event.currentTarget.querySelectorAll<HTMLElement>("[data-record-id]:not([data-stack])")) {
        const box = node.getBoundingClientRect();
        if (rect.width && rect.height && rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top) ids.add(node.dataset.recordId!);
      }
      onSelect?.(ids);
      setMarquee(rect);
    }
  }
  function finish(event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (current.moved) {
      suppressClick.current = true;
      if (current.kind === "reorder" && !cancelled) {
        const over = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-record-id]");
        if (over && event.currentTarget.contains(over)) {
          onMove?.(current.source, over.dataset.recordId!);
          focusRecord(event.currentTarget, current.source, "[data-move-handle]");
        }
      }
      if (current.kind === "marquee" && cancelled) onSelect?.(current.initial);
    }
    setMarquee(null);
    setDropTarget(null);
  }
  return { marquee, dropTarget, handlers: {
    onPointerDown: pointerDown,
    onPointerMove: pointerMove,
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => finish(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => finish(event, true),
    onLostPointerCapture: (event: ReactPointerEvent<HTMLDivElement>) => finish(event, true),
    onClickCapture: (event: React.MouseEvent<HTMLDivElement>) => {
      if (suppressClick.current && event.detail > 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      suppressClick.current = false;
    },
  } };
}
