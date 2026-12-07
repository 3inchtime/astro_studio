import type { NodeKind, WorkflowNode } from "./graph";

export const column = 340;

// Graph changes can arrive before React Flow has measured the cards.
export const layoutHeight: Record<NodeKind, number> = {
  text: 260, reference: 620, generate: 600, model: 360, canvas: 360,
  textToImage: 720, imageToImage: 980,
};

export function availablePosition(nodes: WorkflowNode[], kind: NodeKind, x: number, y: number) {
  const neighbors = nodes.filter(node => Math.abs(node.x - x) < column).sort((a, b) => a.y - b.y);
  for (const node of neighbors) {
    const bottom = node.y + layoutHeight[node.kind];
    if (y < bottom && node.y < y + layoutHeight[kind]) y = bottom;
  }
  return { x, y };
}
