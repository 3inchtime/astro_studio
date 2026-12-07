import { makeNode, type WorkflowGraph } from "./graph";

/** Saved v1 workflows from the original three-node palette. */
export function legacyGraph(): WorkflowGraph {
  const prompt = makeNode("text", 40, 80);
  const generator = makeNode("generate", 370, 120);
  return { version: 1, nodes: [prompt, generator], edges: [{ source: prompt.id, target: generator.id }] };
}
