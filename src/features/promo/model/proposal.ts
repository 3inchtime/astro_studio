import { proposePromo, savePromoImage } from "../commands";
import { abortError } from "./modelAbort";
import {
  parseReferenceCamera,
  type ReferenceCameraEstimate,
} from "./referenceCamera";
import { referenceCanvas } from "./ReferenceImage";
import { calibrate, orientedSize } from "./calibration";
import {
  createSubject,
  fixedDimension,
  isModelingTool,
  modelingTools,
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
    draft.program ||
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
        "surface",
        "loft",
        "courtyard",
        "diameter",
        "tubePath",
        "holes",
        "color",
        "opacity",
        "roughness",
        "metalness",
      ] as const) {
        const evidence = previous.parameterEvidence[key];
        const omittedFinish =
          (key === "roughness" || key === "metalness" || key === "opacity") &&
          next[key] === undefined &&
          previous[key] !== undefined;
        if (!fixedEvidence(evidence) && !omittedFinish) continue;
        if (key === "surface" && next.kind !== "surface")
          throw new Error("fixedParameter");
        if (key === "courtyard" && next.kind !== "courtyard")
          throw new Error("fixedParameter");
        if (key === "loft" && next.kind !== "loft")
          throw new Error("fixedParameter");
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
export async function prepareModelReference(
  documentId: string,
  reference: PromoSubject["references"][number],
  signal?: AbortSignal,
) {
  const canvas = await referenceCanvas(reference);
  if (signal?.aborted) throw abortError();
  return (await savePromoImage(documentId, canvas.toDataURL("image/png"))).path;
}

export async function proposeParts(
  subject: PromoSubject,
  documentId: string,
  instruction: string,
  fresh = false,
  workflow: "drawings" | "description" = "drawings",
  onOutput?: (delta: string) => void,
  onReferenceCamera?: (
    estimate: ReferenceCameraEstimate | undefined,
    primaryImagePath: string,
  ) => void,
  signal?: AbortSignal,
) {
  if (subject.references.length > 8) throw new Error("referenceLimit");
  if (workflow === "drawings" && !subject.references.length)
    throw new Error("addReference");
  if (
    workflow === "drawings" &&
    !subject.references.every(hasConfirmedDirection)
  )
    throw new Error("confirmDirections");
  if (!hasTauriRuntime()) throw new Error("requiresDesktop");
  const imagePaths = await Promise.all(
    subject.references.map((v) => prepareModelReference(documentId, v, signal)),
  );
  const primary = subject.references[0];
  if (signal?.aborted) throw abortError();
  const estimateCamera =
    primary &&
    (!hasConfirmedDirection(primary) || primary.projection !== "orthographic");
  type DraftResponse = { parts: ModelPart[]; referenceCamera?: unknown };
  const request = (feedback?: {
    error: string;
    target?: { id: string; kind: string };
    availableIds?: string[];
    previous: unknown;
  }) =>
    proposePromo<{ parts: ModelPart[]; referenceCamera?: unknown }>(
      "model",
      instruction,
      {
        ...(feedback && {
          validationFeedback: feedback,
          correction: feedback.target
            ? "Return just one complete replacement part with the target ID. Preserve other parts. For an invalid loft, check normalized coordinates, matching vertex counts, winding and self-intersections, or switch to a different generic tool."
            : "Return the corrected complete assembly. Use unique IDs and valid references to parts present in this assembly.",
        }),
        unit: proposalUnit(subject, fresh),
        task:
          workflow === "description"
            ? "model_from_description"
            : "model_from_drawings",
        coordinateSystem:
          "Y up, front +Z, dimensions XYZ. Position is the center, not the bottom, of a box, cylinder, lathe or extrusion. A shape with height H at Y has top Y+H/2 and bottom Y-H/2 before rotation. Respect labeled views and calibration. Output geometry in the requested unit. Use ruler lengths in mm to recover physical size only for mm drafts. Image order matches views. Keep occluded parts inferred. Return a complete part list. Include provenance for inferred, observed and user dimensions. For a lathe profile x is radius and y is height. Model continuous bent rails as tubes. Tube dimensions are positive centerline spans; keep a constant axis at normalized zero and use 1 for its unused dimension. Diameter is independent of span. Omit tube for other kinds. Mark evidence as user only for a previously user-set value.",
        modelingGuidance:
          workflow === "description"
            ? [
                "Translate the brief into distinct editable parts that form a recognizable silhouette from several angles. Use any supplied photos to match relative dimensions and visible finishes. Use inferred evidence without photos.",
                "Use Y up and +Z forward. Dimensions are local before rotation; rotation is XYZ in degrees. Cylinders have a local Y axle. Extrude a closed local XY outline along Z and rotate it into place. For a lathe, profile x is radius and y is height.",
                "Identify structural parts, supports, openings, symmetry and materials directly from the brief and photos. Use descriptive stable IDs. Build unfamiliar geometry from indexed triangles or connected smooth patches when sweeps and lofts cannot capture its topology.",
                "Write one complete part per line for the live modeling console. Omit optional evidence maps, unused profile, parentId, repeat and step for single parts. Use stable IDs and unique descriptive names; preserve existing measured dimensions.",
              ]
            : [
                "Build an editable procedural assembly. Match the silhouette and physical contacts across all observed views before choosing details.",
                "Use continuous circular tubes for visible bent rails, round legs and cross braces. Keep separate mirrored armrests independently named and editable, or model a genuinely continuous U-rail.",
                "Model identifying negative space. For a perforated sheet, extrude its outline with elliptical through-holes in local XY. Use a rotated thin extrusion for a horizontal panel; dimensions are local before rotation. Count visible rows and holes in the best view. Do not fake holes with dark paint or invent hidden perforations.",
                "For each part, match its source outline, relative scale, placement, color and visible connections. Treat monochrome technical linework as shape evidence; only set roughness and metalness when the material is specified or reasonably visible. Treat estimated finish as inferred evidence.",
              ],
        loftGuidance:
          "For silhouettes whose width or height changes along depth, use a loft with cross sections at landmarks such as shoulders, ridges and transitions. Use a small nonzero cap at a tapered end. Place each section's corresponding corners in the same order with a consistent starting landmark. Use local dimensions and rotate the finished part into place. Preserve section IDs when editing.",
        responseSchema: {
          ...(estimateCamera
            ? {
                referenceCamera: {
                  azimuth:
                    "optional first photo camera azimuth in degrees, 0 faces +Z and 90 faces +X (camera location)",
                  elevation: "degrees above the model's horizontal plane",
                  bounds:
                    "normalized [left,top,right,bottom] of the subject in image 1, excluding background; omit referenceCamera when uncertain",
                },
              }
            : {}),
          parts: [
            {
              id: "stable name",
              name: "part label",
              kind: modelingTools.join("|"),
              surface:
                "surface only. Free indexed mesh: {type:'triangles',points:[[x,y,z],...],faces:[[i,j,k],...],flat?:boolean}. Faces index points from zero, counterclockwise outside. For smooth sheets: {type:'bezier',points:[16 XYZ control points in four rows of four]}. Every point is local XYZ in [-0.5,0.5] multiplied by dimensions. Join patches with matching edge controls. Use separate parts for different materials. Omit surface for other kinds.",
              loft: {
                sections:
                  "loft only: 2–24 {id,z,profile} sections sorted by strictly increasing local z. Coordinates z,x,y in [-0.5,0.5] scaled by dimensions. profile is 3–64 corresponding [x,y] vertices counterclockwise viewed from +Z; omit repeated closing vertex. Each id unique and stable.",
                mirrorX: "optional boolean: reflect this part across local X=0",
                crease:
                  "optional boolean: true for hard planar facets, false for smooth side normals",
              },
              tube: {
                path: "tube only: 2–64 local XYZ centerline points in [-0.5,0.5], scaled by dimensions",
                diameter:
                  "tube only: circular outside diameter in draft units, independent of span",
              },
              holes:
                "optional extrude only: [centerX, centerY, radiusX, radiusY][] inside the profile in the same local XY coordinate system; max 64 disjoint holes",
              parentId: "optional parent id",
              connectsTo:
                "optional IDs of separate parts whose surfaces should physically meet this part. Use only intended joints and supports. Omit for intended gaps or fully enclosed parts. Max 128 expanded contacts.",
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
              opacity: "optional 0–1: transparent to opaque",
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
          if (workflow === "description" && !hasConfirmedDirection(ref)) {
            return {
              id: ref.id,
              imageNumber: index + 1,
              direction: "unassigned",
              projection: "perspective",
              orientedSize: orientedSize(ref),
              mmPerPixel: null,
            };
          }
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
      ...(onOutput ? [onOutput] : []),
    );
  const validate = (response: DraftResponse) => {
    if (!Array.isArray(response?.parts) || !response.parts.length)
      throw new Error("invalidPart");
    // Providers often omit unused fields. Never infer a repeat spacing or an outline.
    const parts = response.parts.map((part) => {
      if (!part || typeof part !== "object") throw new Error("invalidPart");
      if (
        !isModelingTool(part.kind) &&
        !(
          !fresh &&
          subject.draft.parts.some(
            (p) => p.id === part.id && p.kind === part.kind,
          )
        )
      )
        throw new Error("invalidPart");
      const repeat = part.repeat === undefined ? 1 : part.repeat;
      return {
        ...part,
        rotation: part.rotation ?? ([0, 0, 0] as ModelPart["rotation"]),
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
            "surface",
            "loft",
            "diameter",
            "color",
            "opacity",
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
          part.profile === undefined &&
          !["lathe", "extrude"].includes(part.kind)
            ? []
            : part.profile,
      };
    });
    try {
      validateParts(parts, subject.references);
    } catch (error) {
      // Isolate malformed geometry without misdiagnosing a valid parent reference.
      for (const part of parts) {
        try {
          validateParts(
            [{ ...part, parentId: undefined, connectsTo: undefined }],
            subject.references,
          );
        } catch (partError) {
          throw Object.assign(
            partError instanceof Error ? partError : new Error("invalidPart"),
            {
              target: { id: part.id, kind: part.kind },
            },
          );
        }
      }
      throw error;
    }
    return parts;
  };
  let response = await request();
  let parts: ModelPart[];
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw abortError();
    try {
      parts = validate(response);
      break;
    } catch (error) {
      const target =
        error instanceof Error && "target" in error
          ? (error.target as { id: string; kind: string })
          : undefined;
      const code = error instanceof Error ? error.message : "invalidPart";
      const previous = Array.isArray(response?.parts) ? response.parts : [];
      const index = target?.id
        ? previous.findIndex((p) => p?.id === target.id)
        : -1;
      if (attempt === 2) {
        onOutput?.(
          "\n" + [code, target?.id, target?.kind].filter(Boolean).join(" · "),
        );
        throw error;
      }
      const rejected = index >= 0 ? previous[index] : previous;
      const serialized = JSON.stringify(rejected);
      const replacement = await request({
        error: code,
        target: index >= 0 ? target : undefined,
        availableIds: previous
          .map((p) => p?.id)
          .filter(Boolean)
          .slice(0, 150),
        previous:
          serialized.length <= 24000 ? rejected : serialized.slice(0, 24000),
      });
      if (index < 0) response = replacement;
      else {
        const corrected = replacement?.parts?.find((p) => p?.id === target?.id);
        if (corrected) {
          const merged = previous.slice();
          merged[index] = corrected;
          response = { ...response, parts: merged };
        }
      }
    }
  }
  if (imagePaths.length)
    onReferenceCamera?.(
      estimateCamera
        ? parseReferenceCamera(response.referenceCamera)
        : undefined,
      imagePaths[0],
    );
  return parts;
}
