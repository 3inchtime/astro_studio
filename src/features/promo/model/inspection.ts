import i18n from "../../../i18n";
import { hasTauriRuntime } from "../../../lib/desktop";
import { proposePromo, savePromoImage } from "../commands";
import { referenceCanvas } from "./ReferenceImage";
import { calibrate, orientedSize } from "./calibration";
import { calibratedCamera } from "./cameraRecipe";
import {
  hasConfirmedDirection,
  type ModelDraft,
  type PromoSubject,
  type ReferenceView,
} from "./types";

const priorities = ["high", "medium", "low"] as const;
const categories = ["shape", "detail", "material", "connection"] as const;
const certainties = ["observed", "uncertain"] as const;
export interface InspectionFinding {
  partId: string;
  viewId: string;
  priority: (typeof priorities)[number];
  category: (typeof categories)[number];
  certainty: (typeof certainties)[number];
  reason: string;
}

function registeredScale(draft: ModelDraft, view: ReferenceView) {
  if (!hasConfirmedDirection(view) || view.projection !== "orthographic")
    return;
  // Rulers are in millimetres. A relative model needs a scale established in its own units.
  const scale =
    (draft.unit === "mm" ? calibrate(view) : undefined) ??
    view.modelUnitsPerPixel;
  return scale && Number.isFinite(scale) && scale > 0 ? scale : undefined;
}
export function inspectionCamera(draft: ModelDraft, view: ReferenceView) {
  const scale = registeredScale(draft, view);
  if (!scale) throw new Error("scaleFirst");
  return calibratedCamera(view, scale);
}
export function inspectionViews(subject: PromoSubject) {
  const eligible = subject.references.filter((v) =>
    registeredScale(subject.draft, v),
  );
  const planes = [
    ["front", "rear"],
    ["right", "left"],
    ["top", "plan"],
  ];
  const distinct = planes.flatMap((directions) => {
    const view = eligible.find((v) => directions.includes(v.direction));
    return view ? [view] : [];
  });
  return [...distinct, ...eligible.filter((v) => !distinct.includes(v))].slice(
    0,
    3,
  );
}

export async function inspectModelViews(
  documentId: string,
  subject: PromoSubject,
  views: readonly ReferenceView[],
  captureView: (view: ReferenceView) => string,
): Promise<InspectionFinding[]> {
  if (!hasTauriRuntime()) throw new Error("requiresDesktop");
  if (
    subject.draft.source ||
    !subject.draft.parts.length ||
    !views.length ||
    views.length > 3 ||
    new Set(views.map((v) => v.id)).size !== views.length ||
    views.some(
      (v) =>
        !subject.references.includes(v) || !registeredScale(subject.draft, v),
    )
  )
    throw new Error("invalidPart");
  // Capture every render before yielding. All pixels then belong to the same loaded model.
  const renders = views.map(captureView);
  const pairs = await Promise.all(
    views.map(async (view, i) => {
      const original = await referenceCanvas(view, 1024);
      const paths = await Promise.all(
        [original.toDataURL("image/png"), renders[i]].map((png) =>
          savePromoImage(documentId, png),
        ),
      );
      return {
        paths: paths.map((p) => p.path),
        info: {
          id: view.id,
          direction: view.direction,
          originalImage: 2 * i + 1,
          renderImage: 2 * i + 2,
          size: [original.width, original.height],
          orientedSize: orientedSize(view),
          origin: view.origin,
          originMarked: !!view.originMarked,
          modelUnitsPerPixel: registeredScale(subject.draft, view),
        },
      };
    }),
  );
  const result = await proposePromo<{ findings: InspectionFinding[] }>(
    "model",
    "Inspect each numbered original drawing and its same-camera model render. Prioritize the supplied critical features. Look for visible shape, detail, material and connection discrepancies. " +
      "Cite the part and the view that best shows each discrepancy. Mark ambiguous registration, shading, or occlusion as uncertain and explain the evidence. Do not infer hidden details. " +
      "Return up to twelve concise findings in the requested language, ordered by priority. Return an empty findings array when there is no supported discrepancy. Do not produce edits.",
    {
      task: "inspect_model_views",
      language: i18n.resolvedLanguage || i18n.language,
      unit: subject.draft.unit,
      features: subject.features,
      views: pairs.map((p) => p.info),
      parts: subject.draft.parts.map((part) => ({
        id: part.id,
        name: part.name,
        kind: part.kind,
        parentId: part.parentId,
        color: part.color,
        roughness: part.roughness,
        metalness: part.metalness,
        dimensions: part.dimensions,
        position: part.position,
        rotation: part.rotation,
        repeat: part.repeat,
        tubeDiameter: part.tube?.diameter,
        holeCount: part.holes?.length,
      })),
      responseSchema: {
        findings: [
          {
            priority: "high|medium|low",
            category: "shape|detail|material|connection",
            certainty: "observed|uncertain",
            partId: "part ID",
            viewId: "view ID",
            reason: "brief visual evidence",
          },
        ],
      },
    },
    pairs.flatMap((p) => p.paths),
  );
  if (!Array.isArray(result?.findings) || result.findings.length > 12)
    throw new Error("invalidPart");
  const findings = result.findings.map((f) => {
    if (
      !f ||
      !priorities.includes(f.priority) ||
      !categories.includes(f.category) ||
      !certainties.includes(f.certainty) ||
      !subject.draft.parts.some((p) => p.id === f.partId) ||
      !views.some((v) => v.id === f.viewId) ||
      typeof f.reason !== "string" ||
      !f.reason.trim() ||
      f.reason.length > 1600
    )
      throw new Error("invalidPart");
    return {
      partId: f.partId,
      viewId: f.viewId,
      priority: f.priority,
      category: f.category,
      certainty: f.certainty,
      reason: f.reason.trim(),
    };
  });
  return findings.sort(
    (a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority),
  );
}
