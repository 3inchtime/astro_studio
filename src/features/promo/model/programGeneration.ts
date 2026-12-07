import { MAX_THREE_PROGRAM_LENGTH } from "./threeProgramLimits";
import { proposePromo } from "../commands";
import { calibrate, orientedSize } from "./calibration";
import type { ModelGenerationRequest } from "./generateModelDraft";
import { cancellable } from "./modelAbort";
import { prepareModelReference } from "./proposal";
import { parseReferenceCamera } from "./referenceCamera";
import { resolvePhotoCamera } from "./referenceCameraEstimate";
import { createProgramRenderer } from "./refinementRenderer";
import { hasConfirmedDirection, type ModelDraft } from "./types";

const programSchema = {
  program:
    "Complete synchronous function body receiving THREE, returning a THREE.Group",
};
const reviewSchema = {
  reason: "Concise visual evidence for the decision",
  nextChange:
    "Single most important remaining correction to the selected version, or null if satisfactory",
};
const comparisonSchema = {
  ...reviewSchema,
  preferred: "baseline or candidate",
};

function requiredText(value: unknown, limit: number) {
  if (typeof value !== "string" || !value.trim() || value.length > limit)
    throw new Error("proposalFailed");
  return value.trim();
}

function readReview(reply: Record<string, unknown>) {
  return {
    reason: requiredText(reply.reason, 2000),
    nextChange:
      reply.nextChange === null ? null : requiredText(reply.nextChange, 2000),
  };
}

export async function generateProgramDraft(req: ModelGenerationRequest) {
  const { signal, subject, instruction } = req;
  const references = subject.references;
  if (references.length > 8) throw new Error("referenceLimit");
  const paths = await cancellable(signal, () =>
    Promise.all(
      references.map((reference) =>
        prepareModelReference(req.documentId, reference, signal),
      ),
    ),
  );
  const views = references.map((reference, index) => {
    const registered = hasConfirmedDirection(reference);
    return {
      id: reference.id,
      imageNumber: index + 1,
      direction: registered ? reference.direction : "unassigned",
      projection: registered ? reference.projection : "perspective",
      orientedSize: orientedSize(reference),
      mmPerPixel: registered ? calibrate(reference) : null,
      ...(registered && { origin: reference.origin, ruler: reference.ruler }),
    };
  });
  const existing = subject.draft.program ? subject.draft : undefined;
  const unit =
    existing?.unit ??
    (views.some((view) => view.mmPerPixel !== null)
      ? "mm"
      : subject.draft.unit);
  let modelingServiceId: string | undefined;
  async function ask(
    task: string,
    responseSchema: Record<string, string>,
    context: Record<string, unknown>,
    renders: string[] = [],
    renderRoles: string[] = [],
  ) {
    return cancellable(signal, () =>
      proposePromo<Record<string, unknown>>(
        "model",
        instruction,
        {
          task,
          responseSchema,
          views,
          unit,
          features: subject.features,
          imageRoles: [
            ...views.map((v) => "Reference " + v.imageNumber),
            ...renderRoles,
          ],
          ...context,
        },
        paths,
        (delta) => {
          if (!signal.aborted) req.onOutput(delta);
        },
        renders,
        modelingServiceId,
      ),
    );
  }
  const assessment = await ask(
    "program_assess",
    {
      specification:
        "Compact modeling specification: silhouettes, proportions, axes, sections, openings, contacts, materials, priorities, inferred hidden surfaces and uncertainties",
      camera:
        "Optional primary reference camera {azimuth,elevation,bounds}, camera azimuth 0 sees +Z, 90 sees +X; elevation in degrees; normalized [left,top,right,bottom] object bounds",
    },
    {
      currentProgram: existing?.program,
      mode: req.reviewOnly ? "review" : existing ? "edit" : "create",
    },
  );
  if (typeof assessment.modelingServiceId === "string")
    modelingServiceId = assessment.modelingServiceId;
  const specification = requiredText(assessment.specification, 12000);
  const camera = references.length
    ? await resolvePhotoCamera(
        references[0],
        paths[0],
        parseReferenceCamera(assessment.camera),
        signal,
        modelingServiceId,
      )
    : undefined;

  let renderer: Awaited<ReturnType<typeof createProgramRenderer>> | undefined;
  let best = existing,
    accepted = 0;
  const viewRoles = ["Current model, primary", "Current model, alternate"];
  type Rendered = { draft: ModelDraft; images: string[] };
  async function render(draft: ModelDraft): Promise<Rendered> {
    if (!renderer)
      renderer = await createProgramRenderer(
        draft,
        references[0],
        camera,
        signal,
      );
    const primary = await cancellable(signal, () => renderer!.capture(draft));
    const alternate = await cancellable(signal, () =>
      renderer!.captureAlternate(draft),
    );
    return { draft, images: [primary, alternate] };
  }
  async function generate(
    task: string,
    baseline?: Rendered,
    correction?: string,
  ): Promise<Rendered> {
    let feedback: Record<string, string> | undefined;
    for (let attempt = 0; ; attempt++) {
      const reply = await ask(
        task,
        programSchema,
        {
          specification,
          currentProgram: baseline?.draft.program,
          correction,
          ...feedback,
        },
        baseline?.images,
        baseline ? viewRoles : [],
      );
      try {
        const program = requiredText(reply.program, MAX_THREE_PROGRAM_LENGTH);
        return await render({
          ...(baseline?.draft ?? subject.draft),
          unit,
          parts: [],
          program,
        });
      } catch (error) {
        if (signal.aborted || attempt >= 1) throw error;
        feedback = {
          rejectedProgram:
            typeof reply.program === "string"
              ? reply.program.slice(0, MAX_THREE_PROGRAM_LENGTH)
              : "",
          validationError:
            error instanceof Error
              ? error.message.slice(0, 1000)
              : "Could not render the program",
        };
      }
    }
  }
  const result = (draft: ModelDraft, stop: string, detail?: string) => ({
    draft,
    review: { accepted, stop, detail, unresolvedContacts: undefined },
  });
  try {
    let baseline = existing
      ? await render(existing)
      : await generate("program_blockout");
    best = baseline.draft;
    req.onDraft(best);
    let correction: string | undefined;
    if (req.reviewOnly) {
      req.onProgress({ round: 1, stage: "critique" });
      const review = readReview(
        await ask(
          "program_review",
          reviewSchema,
          { specification },
          baseline.images,
          viewRoles,
        ),
      );
      if (!review.nextChange) return result(best, "matched", review.reason);
      correction = review.nextChange;
    }
    for (let round = 1; round <= 3; round++) {
      req.onProgress({ round, stage: "critique", detail: correction });
      const candidate = await generate(
        correction ? "program_correct" : "program_detail",
        baseline,
        correction,
      );
      req.onProgress({ round, stage: "compare" });
      const judgment = await ask(
        "program_compare",
        comparisonSchema,
        { specification },
        [...baseline.images, ...candidate.images],
        [
          "Baseline primary",
          "Baseline alternate",
          "Candidate primary",
          "Candidate alternate",
        ],
      );
      const { reason, nextChange } = readReview(judgment);
      if (
        judgment.preferred !== "candidate" &&
        judgment.preferred !== "baseline"
      )
        throw new Error("proposalFailed");
      if (judgment.preferred === "candidate") {
        baseline = candidate;
        best = candidate.draft;
        accepted++;
        req.onDraft(best);
        req.onProgress({ round, stage: "kept", draft: best, detail: reason });
      } else req.onProgress({ round, stage: "rollback", detail: reason });
      if (!nextChange)
        return result(
          best,
          judgment.preferred === "candidate" ? "matched" : "rollback",
          reason,
        );
      correction = nextChange;
    }
    return result(best, "limit", correction);
  } catch (error) {
    if (!best || (existing && !accepted && !signal.aborted)) throw error;
    return result(
      best,
      signal.aborted ? "stopped" : "error",
      signal.aborted
        ? undefined
        : error instanceof Error
          ? error.message
          : "proposalFailed",
    );
  } finally {
    renderer?.dispose();
  }
}
