import { createImageObject } from "../../lib/canvas/document";
import type { CanvasDocumentContent, CanvasImageObject } from "../../types";

interface FrameInput {
  id: string;
  path: string;
  width: number;
  height: number;
}

export function placeFrameInputs(
  content: CanvasDocumentContent, layerId: string, nodeId: string, inputs: FrameInput[],
): CanvasDocumentContent {
  const target = content.layers.find(layer => layer.id === layerId);
  if (!target?.visible || target.locked || !inputs.length) return content;

  const { frame } = content;
  const slotWidth = frame.width / inputs.length;
  const replacements = new Map<string, FrameInput>();
  const additions: CanvasImageObject[] = [];
  const existing = new Map(content.layers.flatMap(layer => layer.objects.map(object => [object.id, { layer, object }] as const)));
  inputs.forEach((input, index) => {
    const id = JSON.stringify([nodeId, input.id]);
    const previous = existing.get(id);
    if (previous) {
      if (!previous.layer.locked && previous.layer.visible && previous.object.type === "image"
          && previous.object.image_path !== input.path) replacements.set(id, input);
      return;
    }
    const scale = Math.min(1, slotWidth / input.width, frame.height / input.height);
    additions.push(createImageObject({
      id, image_path: input.path, x: frame.x + slotWidth * index, y: frame.y,
      width: input.width * scale, height: input.height * scale,
      original_width: input.width, original_height: input.height,
    }));
  });
  if (!replacements.size && !additions.length) return content;
  return {
    ...content,
    layers: content.layers.map(layer => {
      const objects = layer.objects.map(object => {
        const input = replacements.get(object.id);
        if (!input || object.type !== "image") return object;
        const { asset_id: _previousAsset, ...rest } = object;
        return { ...rest, image_path: input.path, original_width: input.width, original_height: input.height };
      });
      return { ...layer, objects: layer.id === layerId ? [...objects, ...additions] : objects };
    }),
  };
}
