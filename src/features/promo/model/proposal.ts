import { proposePromo, savePromoImage } from "../commands";
import { referenceCanvas } from "./ReferenceImage";
import { calibrate, orientedSize } from "./calibration";
import {
  createSubject,
  fixedDimension,
  hasConfirmedDirection,
  fixedEvidence,
  validateParts,
  type Evidence,
  type ModelPart,
  type PromoSubject,
} from "./types";
import { hasTauriRuntime } from "../../../lib/desktop";
/** A saved one-part product must keep its geometry unless the user explicitly starts over. */
export function startsWithPlaceholder(subject: PromoSubject, boxLabel: string) {
  const { draft } = subject;
  if (
    subject.revisions.length ||
    draft.source ||
    draft.scale !== 1 ||
    draft.heading !== 0 ||
    draft.unit !== "relative" ||
    draft.upAxis !== "Y" ||
    !draft.grounded
  )
    return false;
  if (!draft.parts.length) return true;
  const [part] = draft.parts;
  if (
    draft.parts.length !== 1 ||
    !["01", boxLabel].includes(part.name) ||
    part.axisEvidence ||
    part.roughness !== undefined ||
    part.metalness !== undefined
  )
    return false;
  const initial = createSubject().draft.parts[0];
  return (Object.keys(initial) as (keyof ModelPart)[]).every(
    (key) =>
      key === "id" ||
      key === "name" ||
      JSON.stringify(initial[key]) === JSON.stringify(part[key]),
  );
}

function proposalUnit(subject: PromoSubject, fresh: boolean) {
  if (!fresh) return subject.draft.unit;
  return subject.references.some((view) => calibrate(view) !== null)
    ? "mm"
    : "relative";
}

export function acceptProposedParts(
  subject: PromoSubject,
  parts: ModelPart[],
  fresh: boolean,
) {
  const draft = fresh ? createSubject().draft : subject.draft;
  const existing = new Map((fresh ? [] : draft.parts).map((p) => [p.id, p]));
  for (const part of parts) {
    const previous = existing.get(part.id);
    const next = structuredClone(part);
    if (previous) {
      for (const key of [
        "position",
        "rotation",
        "repeat",
        "step",
        "profile",
        "diameter",
        "tubePath",
        "holes",
        "color",
        "roughness",
        "metalness",
      ] as const) {
        const evidence = previous.parameterEvidence[key];
        const omittedFinish =
          (key === "roughness" || key === "metalness") &&
          next[key] === undefined &&
          previous[key] !== undefined;
        if (!fixedEvidence(evidence) && !omittedFinish) continue;
        if (key === "holes" && next.kind !== "extrude")
          throw new Error("fixedParameter");
        if (key === "diameter" || key === "tubePath") {
          if (next.kind !== "tube" || !next.tube || !previous.tube)
            throw new Error("fixedParameter");
          if (key === "diameter") next.tube.diameter = previous.tube.diameter;
          else next.tube.path = structuredClone(previous.tube.path);
        } else {
          Object.assign(next, { [key]: structuredClone(previous[key]) });
        }
        if (evidence) next.parameterEvidence[key] = evidence;
        else delete next.parameterEvidence[key];
      }
      for (const i of [0, 1, 2] as const) {
        if (!fixedDimension(previous, i)) continue;
        const axis = (["x", "y", "z"] as const)[i];
        next.dimensions[i] = previous.dimensions[i];
        next.axisEvidence = {
          ...next.axisEvidence,
          [axis]:
            previous.axisEvidence?.[axis] ??
            previous.parameterEvidence.dimensions,
        };
        if (previous.parameterEvidence.dimensions)
          next.parameterEvidence.dimensions =
            previous.parameterEvidence.dimensions;
      }
    }
    existing.set(part.id, next);
  }
  const merged = [...existing.values()];
  validateParts(merged, subject.references);
  return {
    ...draft,
    unit: proposalUnit(subject, fresh),
    source: undefined,
    parts: merged,
  };
}

/** Only observations tied to a supplied drawing are evidence. User locks come from the existing draft. */
function proposalEvidence(
  value: unknown,
  refs: PromoSubject["references"],
): Evidence {
  const inferred: Evidence = { kind: "inferred" };
  if (
    !value ||
    typeof value !== "object" ||
    !("kind" in value) ||
    value.kind !== "observed" ||
    !("viewId" in value)
  )
    return inferred;
  const view = refs.find((r) => r.id === value.viewId);
  if (!view) return inferred;
  if (!("point" in value))
    return { kind: "observed", source: "ai", viewId: view.id };
  const point = value.point,
    [w, h] = orientedSize(view);
  if (
    !Array.isArray(point) ||
    point.length !== 2 ||
    !point.every(Number.isFinite) ||
    point[0] < 0 ||
    point[1] < 0 ||
    point[0] > w ||
    point[1] > h
  )
    return inferred;
  return {
    kind: "observed",
    source: "ai",
    viewId: view.id,
    point: [point[0], point[1]],
  };
}
function evidenceMap(
  value: unknown,
  keys: readonly string[],
  refs: PromoSubject["references"],
) {
  return Object.fromEntries(
    Object.entries(value && typeof value === "object" ? value : {})
      .filter(([key]) => keys.includes(key))
      .map(([key, v]) => [key, proposalEvidence(v, refs)]),
  );
}
export async function proposeParts(
  subject: PromoSubject,
  documentId: string,
  instruction: string,
  fresh = false,
) {
  if (!subject.references.length) throw new Error("addReference");
  if (!subject.references.every(hasConfirmedDirection))
    throw new Error("confirmDirections");
  if (!hasTauriRuntime()) throw new Error("requiresDesktop");
  const imagePaths = await Promise.all(
    subject.references.map(async (v) => {
      const result = await savePromoImage(
        documentId,
        (await referenceCanvas(v)).toDataURL("image/png"),
      );
      return result.path;
    }),
  );
  const response = await proposePromo<{ parts: ModelPart[] }>(
    "model",
    instruction,
    {
      unit: proposalUnit(subject, fresh),
      coordinateSystem:
        "Y up, front +Z, dimensions XYZ. Respect labeled views and calibration. Output geometry in the requested unit. Use ruler lengths in mm to recover physical size only for mm drafts. Image order matches views. Keep occluded parts inferred. Return a complete part list. Include provenance for inferred, observed and user dimensions. For a lathe profile x is radius and y is height. Model continuous bent rails as tubes. Tube dimensions are positive centerline spans; keep a constant axis at normalized zero and use 1 for its unused dimension. Diameter is independent of span. Omit tube for other kinds. Mark evidence as user only for a previously user-set value.",
      modelingGuidance: [
        "Build an editable procedural assembly. Match the silhouette and physical contacts across all observed views before choosing details.",
        "Use continuous circular tubes for visible bent rails, round legs and cross braces. Keep separate mirrored armrests independently named and editable, or model a genuinely continuous U-rail.",
        "Model identifying negative space. For a perforated sheet, extrude its outline with elliptical through-holes in local XY. Use a rotated thin extrusion for a horizontal panel; dimensions are local before rotation. Count visible rows and holes in the best view. Do not fake holes with dark paint or invent hidden perforations.",
        "For each part, match its source outline, relative scale, placement, color and visible connections. Treat monochrome technical linework as shape evidence; only set roughness and metalness when the material is specified or reasonably visible. Treat estimated finish as inferred evidence.",
      ],
      responseSchema: {
        parts: [
          {
            id: "stable name",
            name: "part label",
            kind: "box|cylinder|extrude|lathe|tube",
            tube: {
              path: "tube only: 2–64 local XYZ centerline points in [-0.5,0.5], scaled by dimensions",
              diameter:
                "tube only: circular outside diameter in draft units, independent of span",
            },
            holes:
              "optional extrude only: [centerX, centerY, radiusX, radiusY][] inside the profile in the same local XY coordinate system; max 64 disjoint holes",
            parentId: "optional parent id",
            dimensions: [1, 1, 1],
            position: [0, 0.5, 0],
            rotation: [0, 0, 0],
            repeat: 1,
            step: [0, 0, 0],
            profile: [
              [0, 0],
              [1, 0],
              [0, 1],
            ],
            color: "#d5cbb7",
            roughness: "optional 0–1: smooth to rough",
            metalness: "optional 0–1: dielectric to metal",
            evidence: {
              kind: "observed",
              viewId: "matching view ID",
              point: [0, 0],
            },
            parameterEvidence: { dimensions: { kind: "inferred" } },
          },
        ],
      },
      views: subject.references.map((ref, index) => {
        const { image: _image, ...view } = ref;
        return {
          ...view,
          imageNumber: index + 1,
          orientedSize: orientedSize(ref),
          mmPerPixel: calibrate(ref),
        };
      }),
      existingParts: fresh ? [] : subject.draft.parts,
      features: subject.features,
    },
    imagePaths,
  );
  if (!Array.isArray(response?.parts) || !response.parts.length)
    throw new Error("invalidPart");
  // Providers often omit unused fields. Never infer a repeat spacing or an outline.
  const parts = response.parts.map((part) => {
    if (!part || typeof part !== "object") throw new Error("invalidPart");
    const repeat = part.repeat === undefined ? 1 : part.repeat;
    return {
      ...part,
      evidence: proposalEvidence(part.evidence, subject.references),
      parameterEvidence: evidenceMap(
        part.parameterEvidence,
        [
          "dimensions",
          "position",
          "rotation",
          "repeat",
          "step",
          "profile",
          "holes",
          "tubePath",
          "diameter",
          "color",
          "roughness",
          "metalness",
        ],
        subject.references,
      ),
      ...(part.axisEvidence
        ? {
            axisEvidence: evidenceMap(
              part.axisEvidence,
              ["x", "y", "z"],
              subject.references,
            ),
          }
        : {}),
      ...(part.kind !== "extrude" &&
      Array.isArray(part.holes) &&
      !part.holes.length
        ? { holes: undefined }
        : {}),
      repeat,
      step:
        part.step === undefined && repeat === 1
          ? ([0, 0, 0] as ModelPart["step"])
          : part.step,
      profile:
        part.profile === undefined && !["lathe", "extrude"].includes(part.kind)
          ? []
          : part.profile,
    };
  });
  validateParts(parts, subject.references);
  return parts;
}
