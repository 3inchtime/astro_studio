import i18n from "../../../i18n";
import { hasTauriRuntime } from "../../../lib/desktop";
import { proposePromo, savePromoImage } from "../commands";
import { applyPartChange, type PartChange } from "./partChange";
import type { InspectionFinding } from "./inspection";
import { referenceCanvas } from "./ReferenceImage";
import {
  fixedDimension,
  fixedEvidence,
  type ModelDraft,
  type ModelPart,
  type ReferenceView,
} from "./types";

/** Both images represent the same oriented crop and camera. Keep the source image first. */
export async function proposeReviewCorrection(
  documentId: string,
  draft: ModelDraft,
  part: ModelPart,
  view: ReferenceView,
  renderPng: string,
  finding?: InspectionFinding,
): Promise<{ reason: string; change: PartChange }> {
  if (!hasTauriRuntime()) throw new Error("requiresDesktop");
  if (
    view.projection !== "orthographic" ||
    (finding && (finding.partId !== part.id || finding.viewId !== view.id)) ||
    !draft.parts.some((p) => p.id === part.id)
  ) {
    throw new Error("invalidPart");
  }
  const original = await referenceCanvas(view, 1024);
  const images = await Promise.all(
    [original.toDataURL("image/png"), renderPng].map((png) =>
      savePromoImage(documentId, png),
    ),
  );
  const { image: _image, ...reference } = view;
  const result = await proposePromo<{
    partId: string;
    viewId: string;
    reason: string;
    change: PartChange | null;
  }>(
    "model",
    "Compare the selected part in image 1 (original) with image 2 (current model render in the same view). " +
      "Check camera registration first. If framing, occlusion or uncertainty prevents a supported local correction, or the part matches, return null for change. " +
      "Otherwise describe one visible discrepancy in the requested language and suggest one absolute numeric adjustment to that part. Respect user and measured parameters. " +
      "For a tube span, change the centerline dimension on that axis and preserve the tube diameter." +
      (finding
        ? " Address only the selected inspection finding. Verify it independently in the image pair, including its uncertainty. If a numeric change cannot address the cited discrepancy, return null."
        : ""),
    {
      task: "review_selected_part",
      language: i18n.resolvedLanguage || i18n.language,
      unit: draft.unit,
      view: reference,
      selected: part,
      ...(finding ? { finding } : {}),
      modelOrientation: {
        upAxis: draft.upAxis,
        heading: draft.heading,
        scale: draft.scale,
      },
      parts: draft.parts.map(
        ({ id, name, parentId, position, dimensions }) => ({
          id,
          name,
          parentId,
          position,
          dimensions,
        }),
      ),
      responseSchema: {
        partId: part.id,
        viewId: view.id,
        reason: "brief description of the visible evidence",
        change: {
          field:
            "dimensions|position|rotation|step|repeat" +
            (part.kind === "tube" ? "|diameter" : ""),
          axis: 0,
          value: "finite absolute number",
        },
      },
    },
    images.map((i) => i.path),
  );
  if (!result || result.partId !== part.id || result.viewId !== view.id)
    throw new Error("invalidPart");
  if (result.change === null) throw new Error("noReviewChange");
  if (
    typeof result.reason !== "string" ||
    !result.reason.trim() ||
    result.reason.length > 1600
  ) {
    throw new Error("invalidPart");
  }
  const raw = result.change;
  const change =
    "axis" in raw && typeof raw.axis === "string" && /^[012]$/.test(raw.axis)
      ? { ...raw, axis: Number(raw.axis) as 0 | 1 | 2 }
      : raw;
  // The desktop command returns provider JSON. Reuse the same numeric and field checks as manual edits.
  if (change.field==="floorCount" || change.field==="floorHeight" || change.field==="outerRadius" || change.field==="rectangularPlan" || change.field === "finishPreset") throw new Error("invalidPart"); // Reference corrections request numeric adjustments.
  applyPartChange(part, change);
  const fixed =
    change.field === "dimensions"
      ? fixedDimension(part, change.axis)
      : fixedEvidence(part.parameterEvidence[change.field]);
  if (fixed) throw new Error("fixedParameter");
  const current =
    change.field === "diameter"
      ? part.tube?.diameter
      : change.field === "repeat"
        ? part.repeat
        : part[change.field][change.axis];
  if (current === change.value) throw new Error("noReviewChange");
  return { reason: result.reason.trim(), change };
}
