import { useEffect, useState } from "react";
import { hasTauriRuntime } from "../../lib/desktop";
import { getGenerationRecipeForOutput, getGenerationRecipeForRequest } from "../../lib/recipeApi";
import { isGenerator, type WorkflowGraph, type WorkflowNode } from "./graph";

const empty: string[] = [];
type Lookup = { paths?: string[]; requestId?: string; outputPath?: string };

function ownsSnapshotImage(node: WorkflowNode, path: string) {
  if (!node.snapshotRequestId) return false;
  if (node.results) return node.results.includes(path);
  if (node.snapshotImagePath) return node.snapshotImagePath === path;
  // Older snapshots used numeric IDs for generated images and UUIDs for later additions.
  return node.localImages?.some(image => /^\d+$/.test(image.id) && image.path === path);
}

function originalLookup(graph: WorkflowGraph, node?: WorkflowNode, path?: string): Lookup {
  if (!node || !path) return {};
  const generator = isGenerator(node.kind) && (node.resultPath === path || node.results?.includes(path));
  if (generator && node.resultOriginalPaths) return { paths: node.resultOriginalPaths };
  if (generator && node.comparisonResultRequestId && node.comparisonRequest) return { paths: node.comparisonRequest.paths };

  const snapshot = ownsSnapshotImage(node, path) ? node : graph.nodes.find(item => ownsSnapshotImage(item, path));
  if (snapshot) {
    if (snapshot.resultOriginalPaths) return { paths: snapshot.resultOriginalPaths };
    const branch = snapshot.comparisonId && graph.nodes.find(item =>
      item.id === snapshot.snapshotSourceId && item.comparisonId === snapshot.comparisonId);
    if (branch && branch.comparisonRequest) return { paths: branch.comparisonRequest.paths };
    if (snapshot.snapshotRequestId !== "legacy-output") return { requestId: snapshot.snapshotRequestId, outputPath: path };
  }
  return generator || snapshot ? { outputPath: path } : {};
}

export function useNodeOriginals(graph: WorkflowGraph, node?: WorkflowNode, outputPath?: string) {
  const { paths, requestId, outputPath: lookupPath } = originalLookup(graph, node, outputPath);
  const [response, setResponse] = useState<{ key: string; paths: string[]; failed: boolean }>();
  const native = Boolean(lookupPath && hasTauriRuntime());
  const key = JSON.stringify([requestId, lookupPath]);

  useEffect(() => {
    if (!native || !lookupPath) return;
    let active = true;
    async function load(path: string) {
      const byRequest = requestId ? await getGenerationRecipeForRequest(requestId) : null;
      const recipe = byRequest ?? await getGenerationRecipeForOutput(path);
      if (active) setResponse({ key, paths: recipe?.source_image_paths ?? empty, failed: !recipe });
    }
    void load(lookupPath).catch(() => {
      if (active) setResponse({ key, paths: empty, failed: true });
    });
    return () => { active = false; };
  }, [key, lookupPath, requestId, native]);

  if (paths) return { originalPaths: paths, loading: false, failed: false };
  if (!native) return { originalPaths: empty, loading: false, failed: Boolean(lookupPath) };
  if (response?.key === key) return { originalPaths: response.paths, loading: false, failed: response.failed };
  return { originalPaths: empty, loading: true, failed: false };
}
