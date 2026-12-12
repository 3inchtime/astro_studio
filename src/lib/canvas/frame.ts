import type { CanvasFrame, CanvasViewport } from "../../types";
import type { CanvasRect, CanvasScreenRect } from "./bounds";

export function frameToScreenRect(
  frame: CanvasFrame,
  viewport: CanvasViewport,
): CanvasScreenRect {
  return {
    x: frame.x * viewport.scale + viewport.x,
    y: frame.y * viewport.scale + viewport.y,
    width: frame.width * viewport.scale,
    height: frame.height * viewport.scale,
    __space: "screen",
  };
}

export function screenPointToCanvasPoint(
  point: { x: number; y: number },
  viewport: CanvasViewport,
): { x: number; y: number } {
  return {
    x: (point.x - viewport.x) / viewport.scale,
    y: (point.y - viewport.y) / viewport.scale,
  };
}

export function clampZoom(nextScale: number, currentScale = 1): number {
  return Math.min(4, Math.max(Math.min(0.2, currentScale), nextScale));
}

export function fitViewportToCanvasRect(
  rect: CanvasRect,
  stageSize: { width: number; height: number },
  padding = 64,
): CanvasViewport {
  const availableWidth = Math.max(1, stageSize.width - padding * 2);
  const availableHeight = Math.max(1, stageSize.height - padding * 2);
  const scale = Math.min(4, availableWidth / rect.width, availableHeight / rect.height);

  return {
    scale,
    x: (stageSize.width - rect.width * scale) / 2 - rect.x * scale,
    y: (stageSize.height - rect.height * scale) / 2 - rect.y * scale,
  };
}

export function panViewportFromPointerDelta(
  viewport: CanvasViewport,
  startPointer: { x: number; y: number },
  currentPointer: { x: number; y: number },
): CanvasViewport {
  return {
    ...viewport,
    x: viewport.x + currentPointer.x - startPointer.x,
    y: viewport.y + currentPointer.y - startPointer.y,
  };
}

export function isSecondaryButtonPan(button: number): boolean {
  return button === 1 || button === 2;
}

export function zoomViewportAtScreenPoint(
  viewport: CanvasViewport,
  screenPoint: { x: number; y: number },
  nextScale: number,
): CanvasViewport {
  const scale = clampZoom(nextScale, viewport.scale);
  const canvasPoint = screenPointToCanvasPoint(screenPoint, viewport);

  return {
    scale,
    x: screenPoint.x - canvasPoint.x * scale,
    y: screenPoint.y - canvasPoint.y * scale,
  };
}

export function resizeFrameByAspect(
  frame: CanvasFrame,
  aspect: string,
): CanvasFrame {
  const components = aspect.split(":").map(value => value.trim());
  const decimal = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
  if (components.length !== 2 || !components.every(value => decimal.test(value))) return frame;
  const [horizontal, vertical] = components.map(Number);
  if (![horizontal, vertical, frame.width, frame.height].every(value => Number.isFinite(value) && value > 0)
      || !Number.isFinite(frame.x) || !Number.isFinite(frame.y)) return frame;

  // Divide first when possible. Reorder the same product for extreme ratios
  // whose intermediate quotient overflows or loses precision below the normal range.
  const scaledWidth = frame.width / horizontal;
  let height = scaledWidth * vertical;
  if (!Number.isFinite(scaledWidth) || scaledWidth < 2 ** -1022) {
    const product = frame.width * vertical;
    height = Number.isFinite(product) && product >= 2 ** -1022
      ? product / horizontal : frame.width * (vertical / horizontal);
  }
  const y = frame.y + (frame.height - height) / 2;
  if (!Number.isFinite(y) || !Number.isFinite(height) || height <= 0) return frame;
  return { ...frame, y, height, aspect };
}

export function applyFramePreset(frame: CanvasFrame, aspect: string): CanvasFrame {
  if (aspect === "custom") return { ...frame, aspect: "free" };
  const next = resizeFrameByAspect(frame, aspect);
  if (next === frame) return frame;
  const { width, height } = next;
  if (width >= 1 && height >= 1 && width <= 8192 && height <= 8192 &&
      Math.round(width) * Math.round(height) <= 16_777_216 && width * height <= 16_777_216) return next;

  // A drag or selection may have produced an arbitrary size. Keep the whole
  // preset inside both the long-edge and pixel budgets of native PNG export.
  const [w, h] = aspect.split(":").map(Number);
  const unit = Math.max(1, Math.floor(Math.min(
    width / w, 8192 / Math.max(w, h), Math.sqrt(16_777_216 / (w * h)),
  )));
  return {
    ...frame, aspect, width: unit * w, height: unit * h,
    x: frame.x + (frame.width - unit * w) / 2,
    y: frame.y + (frame.height - unit * h) / 2,
  };
}

export function viewportFromWheel(
  viewport: CanvasViewport,
  point: { x: number; y: number },
  wheel: {
    deltaX: number;
    deltaY: number;
    ctrlKey?: boolean;
    metaKey?: boolean;
    deltaMode?: number;
  },
): CanvasViewport {
  const unit = wheel.deltaMode === 1 ? 16 : wheel.deltaMode === 2 ? 800 : 1;
  if (wheel.ctrlKey || wheel.metaKey)
    return zoomViewportAtScreenPoint(
      viewport,
      point,
      viewport.scale * Math.exp(-wheel.deltaY * unit * 0.002),
    );
  return {
    ...viewport,
    x: viewport.x - wheel.deltaX * unit,
    y: viewport.y - wheel.deltaY * unit,
  };
}
