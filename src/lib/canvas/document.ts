import type {
  CanvasDocumentContent,
  CanvasFrame,
  CanvasImageObject,
  CanvasLayer,
  CanvasObject,
  CanvasStrokeObject,
  CanvasLineObject,
  CanvasTool,
  CanvasViewport,
} from "../../types";
import { normalizeTextStyle } from "./text";

export const DEFAULT_CANVAS_SIZE = 1024;
export const DEFAULT_BRUSH_COLOR = "#1f2937";
export const DEFAULT_BRUSH_SIZE = 6;
export const DEFAULT_ASPECT = "1:1";

export function createCanvasViewport(
  overrides: Partial<CanvasViewport> = {},
): CanvasViewport {
  return {
    x: 0,
    y: 0,
    scale: 1,
    ...overrides,
  };
}

export function createCanvasFrame(
  overrides: Partial<CanvasFrame> = {},
): CanvasFrame {
  return {
    x: 0,
    y: 0,
    width: DEFAULT_CANVAS_SIZE,
    height: DEFAULT_CANVAS_SIZE,
    aspect: DEFAULT_ASPECT,
    ...overrides,
  };
}

export function createCanvasLayer(
  overrides: Partial<CanvasLayer> = {},
): CanvasLayer {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    name: overrides.name ?? "Sketch",
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    objects: overrides.objects ?? [],
  };
}

export function createCanvasDocumentContent(
  overrides: Partial<CanvasDocumentContent> = {},
): CanvasDocumentContent {
  return {
    version: 2,
    ...(overrides.promo && { promo: overrides.promo }),
    generation_requests: overrides.generation_requests ?? [],
    viewport: createCanvasViewport(overrides.viewport),
    frame: createCanvasFrame(overrides.frame),
    layers: overrides.layers ?? [createCanvasLayer({ id: "layer-1" })],
  };
}

export function getCanvasLayersBackToFront(
  layers: CanvasLayer[],
): CanvasLayer[] {
  return [...layers].reverse();
}

export function isCanvasLayerSelectable(
  layer: Pick<CanvasLayer, "visible" | "locked">,
): boolean {
  return layer.visible && !layer.locked;
}

export function createStrokeObject(
  params: {
    color?: string;
    size?: number;
    opacity?: number;
    points?: number[];
    tool?: Extract<CanvasTool, "brush" | "eraser">;
    id?: string;
  } = {},
): CanvasStrokeObject {
  return {
    type: "stroke",
    id: params.id ?? crypto.randomUUID(),
    tool: params.tool ?? "brush",
    points: params.points ?? [],
    color: params.color ?? DEFAULT_BRUSH_COLOR,
    size: params.size ?? DEFAULT_BRUSH_SIZE,
    opacity: params.opacity ?? 1,
  };
}

export function createImageObject(params: {
  asset_id?: string;
  image_path: string;
  x?: number;
  y?: number;
  width: number;
  height: number;
  original_width?: number;
  original_height?: number;
  rotation?: number;
  opacity?: number;
  id?: string;
}): CanvasImageObject {
  return {
    type: "image",
    id: params.id ?? crypto.randomUUID(),
    image_path: params.image_path,
    ...(params.asset_id ? { asset_id: params.asset_id } : {}),
    x: params.x ?? 0,
    y: params.y ?? 0,
    width: params.width,
    height: params.height,
    original_width: params.original_width ?? params.width,
    original_height: params.original_height ?? params.height,
    rotation: params.rotation ?? 0,
    opacity: params.opacity ?? 1,
  };
}

export function cloneCanvasDocumentContent(
  content: CanvasDocumentContent,
): CanvasDocumentContent {
  return JSON.parse(JSON.stringify(content)) as CanvasDocumentContent;
}

export function sanitizeCanvasDocumentContent(
  content?: CanvasDocumentContent | null,
): CanvasDocumentContent {
  if (!content) {
    return createCanvasDocumentContent();
  }

  return {
    version: 2,
    ...(content.promo && { promo: content.promo }),
    generation_requests: content.generation_requests ?? [],
    viewport: createCanvasViewport(content.viewport),
    frame: createCanvasFrame(content.frame),
    layers:
      content.layers.length > 0
        ? content.layers.map((layer) => ({
            id: layer.id || crypto.randomUUID(),
            name: layer.name || "Layer",
            visible: layer.visible ?? true,
            locked: layer.locked ?? false,
            objects: layer.objects.map(sanitizeCanvasObject),
          }))
        : [createCanvasLayer({ id: "layer-1" })],
  };
}

function sanitizeCanvasObject(object: CanvasObject): CanvasObject {
  if (object.type === "stroke") {
    return createStrokeObject({
      id: object.id,
      tool: object.tool,
      points: object.points,
      color: object.color,
      size: object.size,
      opacity: object.opacity,
    });
  }

  if (object.type === "line" || object.type === "arrow") {
    return {
      type: object.type,
      id: object.id,
      points: object.points ?? [],
      color: object.color ?? DEFAULT_BRUSH_COLOR,
      size: object.size ?? DEFAULT_BRUSH_SIZE,
      opacity: object.opacity ?? 1,
      ...(object.type === "arrow"
        ? {
            headSize:
              object.headSize ??
              Math.max(12, (object.size ?? DEFAULT_BRUSH_SIZE) * 3),
          }
        : {}),
    };
  }
  if (object.type === "text") {
    return {
      ...normalizeTextStyle(object),
      type: object.type,
      id: object.id,
      x: object.x ?? 0,
      y: object.y ?? 0,
      width: object.width ?? 240,
      height: object.height ?? 30,
      rotation: object.rotation ?? 0,
      text: object.text ?? "",
      ...(object.wrapText !== undefined && {wrapText: object.wrapText === true}),
      fontSize: object.fontSize ?? 24,
      color: object.color ?? DEFAULT_BRUSH_COLOR,
      opacity: object.opacity ?? 1,
    };
  }
  if (object.type === "rectangle" || object.type === "ellipse") {
    return {
      type: object.type,
      id: object.id,
      x: object.x ?? 0,
      y: object.y ?? 0,
      width: object.width ?? 1,
      height: object.height ?? 1,
      rotation: object.rotation ?? 0,
      fill: object.fill ?? "transparent",
      color: object.color ?? DEFAULT_BRUSH_COLOR,
      size: object.size ?? DEFAULT_BRUSH_SIZE,
      opacity: object.opacity ?? 1,
    };
  }

  if (object.type !== "image")
    throw new Error(`Unsupported canvas object: ${object.type}`);
  return createImageObject({
    id: object.id,
    image_path: object.image_path,
    asset_id: object.asset_id,
    x: object.x,
    y: object.y,
    width: object.width,
    height: object.height,
    original_width: object.original_width ?? object.width,
    original_height: object.original_height ?? object.height,
    rotation: object.rotation,
    opacity: object.opacity,
  });
}

export function updateImageObject(
  content: CanvasDocumentContent,
  objectId: string,
  updates: Partial<
    Pick<CanvasImageObject, "x" | "y" | "width" | "height" | "rotation">
  >,
): CanvasDocumentContent {
  const clonedContent = cloneCanvasDocumentContent(content);

  return {
    ...clonedContent,
    layers: clonedContent.layers.map((layer) => ({
      ...layer,
      objects: isCanvasLayerSelectable(layer)
        ? layer.objects.map((object) =>
            object.type === "image" && object.id === objectId
              ? {
                  ...object,
                  ...updates,
                  width: Math.max(8, updates.width ?? object.width),
                  height: Math.max(8, updates.height ?? object.height),
                }
              : object,
          )
        : layer.objects,
    })),
  };
}

export function removeCanvasObjects(
  content: CanvasDocumentContent,
  objectIds: string[],
): CanvasDocumentContent {
  const selectedIds = new Set(objectIds);
  const clonedContent = cloneCanvasDocumentContent(content);

  return {
    ...clonedContent,
    layers: clonedContent.layers.map((layer) => ({
      ...layer,
      objects: isCanvasLayerSelectable(layer)
        ? layer.objects.filter((object) => !selectedIds.has(object.id))
        : layer.objects,
    })),
  };
}

export function resetImageObjectAspect(
  content: CanvasDocumentContent,
  objectId: string,
): CanvasDocumentContent {
  let target: CanvasImageObject | null = null;
  for (const layer of content.layers) {
    if (!isCanvasLayerSelectable(layer)) {
      continue;
    }

    const object = layer.objects.find(
      (entry): entry is CanvasImageObject =>
        entry.type === "image" && entry.id === objectId,
    );
    if (object) {
      target = object;
      break;
    }
  }

  if (!target) {
    return cloneCanvasDocumentContent(content);
  }

  const aspect = target.original_width / target.original_height;
  if (!Number.isFinite(aspect) || aspect <= 0) {
    return cloneCanvasDocumentContent(content);
  }

  return updateImageObject(content, objectId, {
    width: target.width,
    height: target.width / aspect,
  });
}

export function getActiveLayer(
  content: CanvasDocumentContent,
  layerId: string | null,
): CanvasLayer | null {
  if (!content.layers.length) {
    return null;
  }

  if (!layerId) {
    return content.layers[0];
  }

  return (
    content.layers.find((layer) => layer.id === layerId) ?? content.layers[0]
  );
}

export function isCanvasPathObject(
  object: CanvasObject,
): object is CanvasStrokeObject | CanvasLineObject {
  return (
    object.type === "stroke" ||
    object.type === "line" ||
    object.type === "arrow"
  );
}
