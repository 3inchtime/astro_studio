import {
  recoverSculptureAppearance,
  scoreSculptureAppearance,
} from "./sculptureAppearance";
import { refineSculptureRelief } from "./sculptureRelief";
import { hasTauriRuntime } from "../../../lib/desktop";
import { proposePromo } from "../commands";
import { abortError, cancellable } from "./modelAbort";
import {
  renderSculpture,
  sculptureSheet,
  type SculptureRender,
} from "./sculptureReview";
import {
  reconstructSculpture,
  type SculptureFrame,
  type SculptureView,
} from "./sculptureSurface";
import type { ModelPart } from "./types";
import i18n from "../../../i18n";

export interface SculptureStep {
  phase?: "shape" | "relief" | "appearance";
  colorError?: { before: number; after: number };
  resolution: number;
  fit: number;
  perView: number[];
  accepted: boolean;
  reviewer: "geometry" | "vision" | "unavailable";
  reason?: string;
}
interface VisualComparison {
  phase: NonNullable<SculptureStep["phase"]>;
  colorError?: SculptureStep["colorError"];
  views: SculptureView[];
  incumbent: SculptureRender;
  candidate: SculptureRender;
}
interface Verdict {
  verdict: "better" | "same" | "worse" | "uncertain";
  reason: string;
}
interface Options {
  color?: string;
  signal?: AbortSignal;
  onProgress?: (step: SculptureStep, part: ModelPart) => void;
  judge?: (input: VisualComparison) => Promise<Verdict>;
}
async function judgeVisuals({
  views,
  incumbent,
  candidate,
  phase,
  colorError,
}: VisualComparison) {
  const source = views.map(({ image }) => {
    if (!image) throw new Error("missingReference");
    return { width: image.width, height: image.height, pixels: image.data };
  });
  const result = await proposePromo<Verdict>(
    "model",
    "Compare the two sculptures to the source views in the corresponding cells. Inspect distinct anatomical or structural landmarks, concavities, negative space and surface relief as well as silhouette. State which differences remain. For an appearance pass, compare the placement and contrast of surface colors on corresponding parts, allowing for lighting differences. Judge whether the candidate improves on, preserves, or harms the incumbent's resemblance. Reply in the requested language.",
    {
      task: "compare_model_renders",
      language: i18n.resolvedLanguage || i18n.language || "en",
      phase,
      foregroundRgbError: colorError,
      referenceImages: [1],
      incumbentRender: 2,
      initialRender: 2,
      candidateRender: 3,
      viewOrder: views.map(({ azimuth, elevation }) => [azimuth, elevation]),
      responseSchema: {
        verdict: "better|same|worse|uncertain",
        reason: "short, specific visual evidence",
      },
    },
    [],
    undefined,
    [
      sculptureSheet(source),
      sculptureSheet(incumbent.panels),
      sculptureSheet(candidate.panels),
    ],
  );
  if (
    !result ||
    !["better", "same", "worse", "uncertain"].includes(result.verdict) ||
    typeof result.reason !== "string" ||
    !result.reason.trim()
  )
    throw new Error("invalidPart");
  return result;
}

/** Compare registered-view fits before committing any candidate. The input-view
 * score guides refinement; it is deliberately separate from independent evaluation. */
export async function runSculptureHarness(
  views: SculptureView[],
  frame: SculptureFrame,
  options: Options = {},
) {
  const signal = options.signal ?? new AbortController().signal;
  const judge =
    options.judge ??
    (hasTauriRuntime() && views.every((v) => v.image)
      ? judgeVisuals
      : undefined);
  const steps: SculptureStep[] = [];
  interface Candidate {
    part: ModelPart;
    render: SculptureRender;
  }
  const nextFrame = () =>
    cancellable(signal, () => new Promise<void>((done) => setTimeout(done, 0)));
  const evaluate = async (
    part: ModelPart,
    resolution: number,
    phase: NonNullable<SculptureStep["phase"]>,
    incumbent?: Candidate,
    requestReview = false,
  ): Promise<Candidate> => {
    if (signal.aborted) throw abortError();
    const render = renderSculpture(part, views, frame);
    // A detail pass optimizes cross-view correspondence. Permit subpixel contour
    // variation, but reject a visible regression in even one registered view.
    const slack = phase === "relief" ? 0.003 : 0;
    const accepted =
      !incumbent ||
      (render.fit >= incumbent.render.fit - slack &&
        render.perView.every(
          (fit, i) => fit >= incumbent.render.perView[i] - 0.01,
        ));
    const step: SculptureStep = {
      phase,
      resolution,
      fit: render.fit,
      perView: render.perView,
      accepted,
      reviewer: "geometry",
    };
    if (phase === "appearance" && incumbent) {
      const before = scoreSculptureAppearance(incumbent.render, views);
      const after = scoreSculptureAppearance(render, views);
      step.accepted = false;
      if (before && after && before.samples === after.samples) {
        step.colorError = { before: before.meanError, after: after.meanError };
        step.accepted =
          accepted &&
          before.meanError - after.meanError >=
            Math.max(0.005, before.meanError * 0.01) &&
          after.perView.every((error, i) => error <= before.perView[i] + 0.02);
      }
    }
    if (incumbent && step.accepted && requestReview && judge) {
      try {
        const result = await cancellable(signal, () =>
          judge({
            views,
            incumbent: incumbent.render,
            candidate: render,
            phase,
            colorError: step.colorError,
          }),
        );
        step.reviewer = "vision";
        step.reason = result.reason;
        step.accepted =
          result.verdict === "better" || result.verdict === "same";
      } catch (error) {
        if (signal.aborted) throw abortError();
        step.reviewer = "unavailable";
        step.reason = error instanceof Error ? error.message : "invalidPart";
        step.accepted = false;
      }
    }
    steps.push(step);
    options.onProgress?.(step, part);
    if (signal.aborted) throw abortError();
    return step.accepted || !incumbent ? { part, render } : incumbent;
  };
  let best: Candidate | undefined;
  const levels = [24, 48, 80];
  for (const resolution of levels) {
    await nextFrame();
    const part = reconstructSculpture(
      views,
      frame,
      resolution,
      options.color ?? "#d7d1c7",
    );
    best = await evaluate(
      part,
      resolution,
      "shape",
      best,
      resolution === levels[levels.length - 1],
    );
  }
  if (!best) throw new Error("noContour");
  if (
    views.every((v) => v.image) &&
    steps[steps.length - 1].reviewer !== "unavailable"
  ) {
    await nextFrame();
    const relief = refineSculptureRelief(best.part, views, frame);
    if (relief)
      best = await evaluate(
        relief,
        best.part.hull?.resolution ?? steps[steps.length - 1].resolution,
        "relief",
        best,
        true,
      );
  }
  if (
    !options.color &&
    views.every((v) => v.image) &&
    steps[steps.length - 1].reviewer !== "unavailable"
  ) {
    await nextFrame();
    const painted = recoverSculptureAppearance(best.part, views, frame);
    if (painted)
      best = await evaluate(
        painted,
        painted.hull!.resolution,
        "appearance",
        best,
        true,
      );
  }
  return { part: best.part, steps };
}
