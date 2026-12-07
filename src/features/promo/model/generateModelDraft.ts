import { generateProgramDraft } from "./programGeneration";
import { cancellable } from "./modelAbort";
import {
  acceptProposedParts,
  prepareModelReference,
  proposeParts,
} from "./proposal";
import type { ReferenceCameraEstimate } from "./referenceCamera";
import { resolvePhotoCamera } from "./referenceCameraEstimate";
import { createRefinementRenderer } from "./refinementRenderer";
import {
  runVisualRefinement,
  type RefinementProgress,
} from "./visualRefinement";
import type { ModelDraft, PromoSubject } from "./types";

export interface ModelGenerationRequest {
  documentId: string;
  subject: PromoSubject;
  instruction: string;
  fresh: boolean;
  reviewOnly?: boolean;
  signal: AbortSignal;
  onOutput: (delta: string) => void;
  onDraft: (draft: ModelDraft) => void;
  onProgress: (progress: RefinementProgress) => void;
}

/** One document edit at completion. Until then candidates and renders are transient. */
export async function generateModelDraft(request: ModelGenerationRequest) {
  const {
    documentId,
    subject,
    instruction,
    fresh,
    signal,
    onOutput,
    onDraft,
    onProgress,
  } = request;
  if (
    !subject.draft.source &&
    (subject.draft.program ||
      (!request.reviewOnly && (fresh || !subject.draft.parts.length)))
  )
    return generateProgramDraft(request);
  let primaryImagePath: string | undefined,
    camera: ReferenceCameraEstimate | undefined;
  const reference = subject.references[0];
  let best: ModelDraft = subject.draft;
  const editing =
    !request.reviewOnly && !fresh && !best.source && best.parts.length > 0;
  if (request.reviewOnly || editing) {
    if (best.source || !best.parts.length) throw new Error("missingReference");
    if (reference)
      primaryImagePath = await cancellable(signal, () =>
        prepareModelReference(documentId, reference, signal),
      );
  } else {
    const parts = await cancellable(signal, () =>
      proposeParts(
        subject,
        documentId,
        instruction,
        fresh,
        "description",
        onOutput,
        (estimate, path) => {
          primaryImagePath = path;
          camera = estimate;
        },
        signal,
      ),
    );
    best = acceptProposedParts(subject, parts, fresh);
  }

  let renderer: ReturnType<typeof createRefinementRenderer> | undefined;
  let accepted = 0;
  onDraft(best);
  try {
    if (reference && !primaryImagePath) throw new Error("missingReference");
    if (reference && primaryImagePath)
      camera = await resolvePhotoCamera(
        reference,
        primaryImagePath,
        camera,
        signal,
      );
    renderer = createRefinementRenderer(best, reference, camera);
    const result = await runVisualRefinement({
      documentId,
      subject: { ...subject, draft: best },
      instruction,
      editing,
      referencePaths: primaryImagePath ? [primaryImagePath] : [],
      capture: renderer.capture,
      captureContacts: renderer.captureContacts,
      signal,
      onProgress(progress) {
        if (signal.aborted) return;
        if (progress.stage === "kept" && progress.draft) {
          best = progress.draft;
          accepted++;
          onDraft(best);
        }
        onProgress(progress);
      },
    });
    if (editing && !result.accepted && result.stop === "error")
      throw new Error(result.detail ?? "proposalFailed");
    return {
      draft: result.draft,
      review: {
        accepted: result.accepted,
        stop: result.stop,
        unresolvedContacts: result.unresolvedContacts,
        detail: result.detail,
      },
    };
  } catch (error) {
    if (editing && !accepted && !signal.aborted) throw error;
    return {
      draft: best,
      review: {
        accepted,
        unresolvedContacts: undefined,
        stop: signal.aborted ? "stopped" : "error",
        detail: signal.aborted
          ? undefined
          : error instanceof Error
            ? error.message
            : undefined,
      },
    };
  } finally {
    renderer?.dispose();
  }
}
