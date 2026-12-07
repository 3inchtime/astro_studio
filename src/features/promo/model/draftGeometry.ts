import { buildGeometry } from "./buildScene";
import { loadGlb } from "./modelAssets";
import { compileThreeProgram } from "./threeProgram";
import type { ModelDraft } from "./types";

export function hasDraftGeometry(draft: ModelDraft) {
  return Boolean(draft.program || draft.source || draft.parts.length);
}

export async function loadDraftGeometry(draft: ModelDraft, signal?: AbortSignal) {
  if (draft.program) return compileThreeProgram(draft.program, signal);
  if (draft.source) return loadGlb(draft.source);
  return buildGeometry(draft.parts);
}
