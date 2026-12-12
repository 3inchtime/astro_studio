import { MAX_THREE_PROGRAM_LENGTH } from "./threeProgramLimits";
import { validSculptureRegistration, type SculptureRegistration } from "./sculptureRegistration";
import { surfaceTriangleCount, type Hull } from "./surfaceHull";
import { newLoft, validateLoft, type Loft } from "./loft";
import { validateHoles, type ProfileHole } from "./perforations";
// Coordinates use a right-handed Y-up frame. All six view directions share the subject origin.
export type Vec2 = readonly [number, number];
export type Vec3 = [number, number, number];
export type Axis = "x" | "y" | "z";
export type Direction = "front" | "right" | "left" | "rear" | "top" | "plan";
import { surfaceTriangles, type Surface } from "./surfaceValidation";
import {validateCourtyard,type Courtyard} from "./courtyard";
export const modelingTools = ["box","cylinder","extrude","lathe","tube","loft","surface"] as const;
export type Shape = typeof modelingTools[number] | "hull" | "pyramid" | "courtyard" | "sailVault";
export function isModelingTool(kind: unknown): kind is typeof modelingTools[number] {
  return modelingTools.some(tool => tool === kind);
}
export type Primitive = "chair" | "tubeChair" | "building" | "bottle" | "block" | "louvrePyramid" | "applePark" | "operaHouse";

export interface ReferenceView {
  id: string;
  image: { assetId: string; path: string; name?: string };
  direction: Direction | "unassigned";
  // Existing documents predate explicit confirmation and retain their assigned directions.
  directionConfirmed?: boolean;
  projection: "orthographic" | "sketch";
  crop: [number, number, number, number];
  modelUnitsPerPixel?: number;
  quarterTurns: number;
  mirrored: boolean;
  origin: Vec2;
  originMarked?: boolean;
  ruler?: { a: Vec2; b: Vec2; length: number };
  level: string;
  sourceSize?: Vec2;
}
export interface Evidence {
  source?: "ai";
  kind: "inferred" | "observed" | "user";
  viewId?: string;
  point?: Vec2;
}
export const DEFAULT_PART_FINISH = {
  roughness: 0.66,
  metalness: 0.08,
} as const;

export interface ModelPart {
  id: string;
  name: string;
  kind: Shape;
  parentId?: string;
  connectsTo?: string[];
  dimensions: Vec3;
  position: Vec3;
  rotation: Vec3; // degrees
  repeat: number;
  step: Vec3;
  color: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  // Multiply each centered local path coordinate by its axis span before sweeping.
  // Diameter is in draft units and is independent of all three spans.
  tube?: { path: Vec3[]; diameter: number };
  surface?: Surface;
  courtyard?: Courtyard;
  loft?: Loft;
  hull?: Hull;
  holes?: ProfileHole[];
  profile: Vec2[]; // normalized XY outline or radius/height pairs
  evidence: Evidence;
  axisEvidence?: Partial<Record<"x" | "y" | "z", Evidence>>;
  parameterEvidence: Partial<
    Record<
      | "dimensions"
      | "position"
      | "rotation"
      | "repeat"
      | "step"
      | "profile"
      | "surface"
      | "courtyard"
      | "loft"
      | "diameter"
      | "tubePath"
      | "holes"
      | "color"
      | "roughness"
      | "metalness"
      | "opacity",
      Evidence
    >
  >;
}
export function fixedEvidence(evidence?: Evidence) {
  return (
    (evidence?.kind === "observed" && evidence.source !== "ai") ||
    evidence?.kind === "user"
  );
}

export function fixedDimension(part: ModelPart, axis: 0 | 1 | 2) {
  // Older drafts can carry a field-wide measurement with no individual axes.
  const specific = part.axisEvidence;
  return specific && Object.values(specific).some(fixedEvidence)
    ? fixedEvidence(specific[(["x", "y", "z"] as const)[axis]])
    : fixedEvidence(part.parameterEvidence.dimensions);
}

/** Last accepted comparison; the saved widths describe that edit, including in older revisions. */
export interface ArmrestReviewRecord {
  viewId: string;
  partIds: string[];
  band: [number, number];
  targetSource: "drawing" | "manufacturer";
  sourceWidthMm: number;
  targetWidthMm: number;
  beforeMm: number;
  afterMm: number;
  method: "measured" | "ai";
}
export interface ModelDraft {
  /** Body of a synchronous factory receiving THREE and returning a Group. */
  program?: string;
  sculpture?: SculptureRegistration;
  armrestReview?: ArmrestReviewRecord;
  parts: ModelPart[];
  source?: { modelAssetId: string; path: string; name: string };
  upAxis: "Y" | "Z";
  heading: number;
  scale: number;
  grounded: boolean;
  unit: "relative" | "mm";
}
export interface ModelRevision {
  id: string;
  name: string;
  draft: ModelDraft;
  references: ReferenceView[];
  features: string[];
}
export interface CameraRecipe {
  id: string;
  name: string;
  modelRevision: string;
  position: Vec3;
  cameraTarget: Vec3;
  up: Vec3;
  projection: "perspective" | "orthographic";
  orthoHeight: number;
  fov: number;
  near: number;
  far: number;
  width: number;
  height: number;
  light: "studio" | "daylight" | "evening";
  background: string;
}
export interface PromoSubject {
  instruction?: string;
  references: ReferenceView[];
  draft: ModelDraft;
  features: string[];
  revisions: ModelRevision[];
  cameras: CameraRecipe[];
  activeRevision?: string;
}
export type PromoModel = PromoSubject;
export interface CapturedView {
  camera: CameraRecipe;
  modelRevision: string;
  rgbPng: string;
  rgbaPng: string;
}
export function hasConfirmedDirection(view: ReferenceView) {
  return view.direction !== "unassigned" && view.directionConfirmed !== false;
}

export function createReference(
  direction: ReferenceView["direction"],
  image: ReferenceView["image"],
  width: number,
  height: number,
): ReferenceView {
  return {
    id: crypto.randomUUID(),
    direction,
    image,
    projection: "orthographic",
    crop: [0, 0, width, height],
    quarterTurns: 0,
    mirrored: false,
    origin: [width / 2, height],
    level: "",
    sourceSize: [width, height],
  };
}
export function createPart(kind: Shape, name: string): ModelPart {
  return {
    id: crypto.randomUUID(),
    name,
    kind,
    dimensions: [1, 1, 1],
    position: [0, 0.5, 0],
    rotation: [0, 0, 0],
    repeat: 1,
    step: [1, 0, 0],
    color: "#d8cec0",
    ...(kind === "loft" ? { loft: newLoft() } : {}),
    ...(kind === "tube"
      ? {
          tube: {
            diameter: 0.05,
            path: [
              [-0.5, 0, 0],
              [0.5, 0, 0],
            ] as Vec3[],
          },
        }
      : {}),
    profile:
      kind === "lathe"
        ? [
            [0.36, 0],
            [0.5, 0.15],
            [0.48, 0.8],
            [0.22, 1],
          ]
        : [
            [0, 0],
            [1, 0],
            [1, 0.65],
            [0.7, 1],
            [0, 1],
          ],
    evidence: { kind: "inferred" },
    parameterEvidence: {},
  };
}
export function createSubject(): PromoSubject {
  return {
    references: [],
    features: [],
    revisions: [],
    cameras: [],
    draft: {
      parts: [createPart("box", "01")],
      upAxis: "Y",
      heading: 0,
      scale: 1,
      grounded: true,
      unit: "relative",
    },
  };
}
export function restoreModelRevision(subject: PromoSubject, revision: ModelRevision): PromoSubject {
  return {
    ...subject,
    draft: structuredClone(revision.draft),
    features: [...revision.features],
    references: structuredClone(revision.references),
    activeRevision: revision.id,
  };
}
export function confirmDraft(subject: PromoSubject): PromoSubject {
  validateParts(subject.draft.parts);
  const id = crypto.randomUUID();
  const rev: ModelRevision = {
    id,
    name: String(subject.revisions.length + 1).padStart(2, "0"),
    draft: structuredClone(subject.draft),
    references: structuredClone(subject.references),
    features: [...subject.features],
  };
  return {
    ...subject,
    activeRevision: id,
    revisions: [...subject.revisions, rev],
  };
}
function finiteArray(value: unknown, n: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === n &&
    value.every(
      (x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1e7,
    )
  );
}
function checkEvidence(evidence: Evidence, references?: ReferenceView[]) {
  if (!evidence || !["inferred", "observed", "user"].includes(evidence.kind))
    throw new Error("invalidEvidence");
  if (
    evidence.kind === "observed" &&
    (!evidence.viewId ||
      (references && !references.some((v) => v.id === evidence.viewId)))
  )
    throw new Error("invalidEvidence");
  if (evidence.point && !finiteArray(evidence.point, 2))
    throw new Error("invalidEvidence");
}
export const TUBE_SIDES = 16;
export function tubeSweepSteps(pointCount: number) {
  // Each interior corner contributes a straight run and a rounded bend.
  return pointCount === 2 ? 1 : (2 * pointCount - 3) * 8;
}

export function validateTube(tube: ModelPart["tube"], dimensions: Vec3) {
  if (
    !tube ||
    !Number.isFinite(tube.diameter) ||
    tube.diameter < 1e-5 ||
    tube.diameter > 1e7 ||
    !Array.isArray(tube.path) ||
    tube.path.length < 2 ||
    tube.path.length > 64
  )
    throw new Error("invalidPart");
  let previousDirection: number[] | undefined;
  for (let i = 0; i < tube.path.length; i++) {
    const point = tube.path[i];
    if (!finiteArray(point, 3) || point.some((n) => Math.abs(n) > 0.5))
      throw new Error("invalidPart");
    if (i === 0) continue;
    const delta = point.map(
      (v, axis) => (v - tube.path[i - 1][axis]) * dimensions[axis],
    );
    const length = Math.hypot(...delta);
    if (length < 1e-5) throw new Error("invalidPart");
    const direction = delta.map((n) => n / length);
    // A reversal has no unique bend plane or cross-section normal.
    if (
      previousDirection &&
      direction.reduce(
        (dot, n, axis) => dot + n * previousDirection![axis],
        0,
      ) < -0.9999999
    )
      throw new Error("invalidPart");
    previousDirection = direction;
  }
}

export function validateParts(
  parts: ModelPart[],
  references?: ReferenceView[],
) {
  if (!Array.isArray(parts) || parts.length > 150)
    throw new Error("complexity");
  const byId = new Map(parts.map((p) => [p.id, p]));
  if (byId.size !== parts.length) throw new Error("invalidPart");
  let total = 0;
  let sweptTriangles = 0;
  let renderedSweptTriangles = 0;
  let renderedHoles = 0;
  let contacts = 0;
  for (const p of parts) {
    if (
      !p ||
      typeof p.id !== "string" ||
      !p.id ||
      typeof p.name !== "string" ||
      !p.name.trim() ||
      !["box", "cylinder", "extrude", "lathe", "hull", "tube", "loft", "pyramid","courtyard","sailVault","surface"].includes(p.kind)
    )
      throw new Error("invalidPart");
    if (
      !finiteArray(p.dimensions, 3) ||
      p.dimensions.some((n) => n <= 0) ||
      !finiteArray(p.position, 3) ||
      !finiteArray(p.rotation, 3) ||
      !finiteArray(p.step, 3)
    )
      throw new Error("invalidSize");
    if (
      !Number.isInteger(p.repeat) ||
      p.repeat < 1 ||
      p.repeat > 160 ||
      (total += p.repeat) > 1500
    )
      throw new Error("complexity");
    if (
      !/^#[0-9a-f]{6}$/i.test(p.color) ||
      [p.roughness, p.metalness, p.opacity].some(
        (n) =>
          n !== undefined &&
          (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1),
      ) ||
      !Array.isArray(p.profile) ||
      p.profile.length > 96 ||
      p.profile.some((v) => !finiteArray(v, 2))
    )
      throw new Error("invalidPart");
    if (
      (p.kind === "extrude" && p.profile.length < 3) ||
      (p.kind === "lathe" &&
        (p.profile.length < 2 || p.profile.some(([r]) => r < 0)))
    )
      throw new Error("invalidPart");
    if (
      p.kind === "hull" &&
      p.hull?.surfaceVersion === undefined &&
      (!p.hull ||
        p.hull.resolution !== 24 ||
        p.hull.bits.length !== 2304 ||
        !/^[a-zA-Z0-9+/]+$/.test(p.hull.bits))
    )
      throw new Error("invalidPart");
    if (p.kind === "hull" && p.hull?.surfaceVersion !== undefined) {
      const triangles = surfaceTriangleCount(p.hull);
      sweptTriangles += triangles;
      renderedSweptTriangles += triangles * p.repeat;
    }
    if (p.holes !== undefined) {
      if (p.kind !== "extrude") throw new Error("invalidPart");
      if (
        !Array.isArray(p.holes) ||
        (renderedHoles += p.holes.length * p.repeat) > 12000
      )
        throw new Error("complexity");
      validateHoles(p.holes, p.profile);
    }
    if (p.loft !== undefined && p.kind !== "loft") throw new Error("invalidPart");
    if (p.kind === "loft") {
      const triangles = validateLoft(p.loft);
      sweptTriangles += triangles;
      renderedSweptTriangles += triangles * p.repeat;
    }
    if (p.kind === "courtyard") {
      validateCourtyard(p.courtyard,p.dimensions);
      const triangles = 384*(8*p.courtyard!.floors+10);
      sweptTriangles+=triangles; renderedSweptTriangles+=triangles*p.repeat;
    } else if(p.courtyard !== undefined) throw new Error("invalidPart");
    if(p.kind==="surface"){const count=surfaceTriangles(p.surface);sweptTriangles+=count;renderedSweptTriangles+=count*p.repeat;}else if(p.surface!==undefined)throw new Error("invalidPart");
    if(p.kind==="sailVault"){sweptTriangles+=5100;renderedSweptTriangles+=5100*p.repeat;}
    if (p.kind === "pyramid") {
      sweptTriangles += 268;
      renderedSweptTriangles += 268 * p.repeat;
    }
    if (p.kind === "tube") {
      validateTube(p.tube, p.dimensions);
      const steps = tubeSweepSteps(p.tube!.path.length);
      const sides = 2 * TUBE_SIDES * steps;
      const endCaps = 2 * (TUBE_SIDES - 2);
      // Repetitions share vertex buffers but require a separate draw per mesh.
      sweptTriangles += sides + endCaps;
      renderedSweptTriangles += (sides + endCaps) * p.repeat;
    }
    if (sweptTriangles > 400_000 || renderedSweptTriangles > 4_000_000)
      throw new Error("complexity");
    if (p.connectsTo !== undefined) {
      if (!Array.isArray(p.connectsTo) || new Set(p.connectsTo).size !== p.connectsTo.length ||
          p.connectsTo.some(id => id === p.id || !byId.has(id))) throw new Error("invalidPart");
      contacts += p.repeat * p.connectsTo.length;
      if (contacts > 128) throw new Error("complexity");
    }
    checkEvidence(p.evidence, references);
    if (typeof p.parameterEvidence !== "object" || !p.parameterEvidence)
      throw new Error("invalidEvidence");
    for (const evidence of Object.values(p.parameterEvidence))
      checkEvidence(evidence, references);
    if (p.axisEvidence)
      for (const evidence of Object.values(p.axisEvidence))
        checkEvidence(evidence, references);
    const seen = new Set([p.id]);
    let id = p.parentId;
    while (id) {
      if (!byId.has(id) || seen.has(id)) throw new Error("parentCycle");
      seen.add(id);
      id = byId.get(id)?.parentId;
    }
  }
}

function hasId(value: unknown): value is string {
  return (
    typeof value === "string" && value.trim().length > 0 && value.length <= 512
  );
}
function distinctIds(value: unknown): boolean {
  if (!Array.isArray(value) || value.some((item) => !item || !hasId(item.id)))
    return false;
  return new Set(value.map((item) => item.id)).size === value.length;
}
function validReference(ref: ReferenceView): boolean {
  if (
    !ref ||
    !hasId(ref.id) ||
    !["unassigned", "front", "rear", "right", "left", "top", "plan"].includes(
      ref.direction,
    ) ||
    (ref.directionConfirmed !== undefined &&
      typeof ref.directionConfirmed !== "boolean") ||
    (ref.direction === "unassigned" && ref.directionConfirmed === true) ||
    (ref.image?.name !== undefined && typeof ref.image.name !== "string") ||
    !["orthographic", "sketch"].includes(ref.projection) ||
    (ref.originMarked !== undefined && typeof ref.originMarked !== "boolean") ||
    !hasId(ref.image?.assetId) ||
    typeof ref.image?.path !== "string" ||
    typeof ref.level !== "string" ||
    !Number.isInteger(ref.quarterTurns) ||
    ref.quarterTurns < 0 ||
    ref.quarterTurns > 3 ||
    typeof ref.mirrored !== "boolean" ||
    !finiteArray(ref.origin, 2) ||
    !finiteArray(ref.crop, 4) ||
    ref.crop[0] < 0 ||
    ref.crop[1] < 0 ||
    ref.crop[2] <= 0 ||
    ref.crop[3] <= 0
  )
    return false;
  if (
    ref.sourceSize &&
    (!finiteArray(ref.sourceSize, 2) ||
      ref.sourceSize.some((n) => n <= 0) ||
      ref.crop[0] + ref.crop[2] > ref.sourceSize[0] ||
      ref.crop[1] + ref.crop[3] > ref.sourceSize[1])
  )
    return false;
  if (
    ref.modelUnitsPerPixel !== undefined &&
    (!Number.isFinite(ref.modelUnitsPerPixel) || ref.modelUnitsPerPixel <= 0)
  )
    return false;
  const ruler = ref.ruler;
  return (
    ruler === undefined ||
    (ruler !== null &&
      finiteArray(ruler.a, 2) &&
      finiteArray(ruler.b, 2) &&
      Number.isFinite(ruler.length) &&
      ruler.length > 0 &&
      Math.hypot(ruler.b[0] - ruler.a[0], ruler.b[1] - ruler.a[1]) > 0)
  );
}
function validDraft(draft: ModelDraft, refs: ReferenceView[]) {
  if (
    !draft ||
    !["relative", "mm"].includes(draft.unit) ||
    !["Y", "Z"].includes(draft.upAxis) ||
    !Number.isFinite(draft.scale) ||
    draft.scale <= 0 ||
    draft.scale > 1e7 ||
    !Number.isFinite(draft.heading) ||
    typeof draft.grounded !== "boolean"
  )
    return false;
  if (
    draft.source &&
    (!hasId(draft.source.modelAssetId) ||
      typeof draft.source.path !== "string" ||
      !hasId(draft.source.name))
  )
    return false;
  if (draft.program !== undefined && (
    typeof draft.program !== "string" || !draft.program.trim() || draft.program.length > MAX_THREE_PROGRAM_LENGTH ||
    draft.source || draft.sculpture || draft.parts?.length !== 0
  )) return false;
  if (draft.sculpture !== undefined && !validSculptureRegistration(draft.sculpture)) return false;
  if (draft.armrestReview !== undefined) {
    const r = draft.armrestReview;
    if (
      !r ||
      !hasId(r.viewId) ||
      !Array.isArray(r.partIds) ||
      r.partIds.length < 1 ||
      r.partIds.length > 2 ||
      new Set(r.partIds).size !== r.partIds.length ||
      !r.partIds.every(hasId) ||
      !finiteArray(r.band, 2) ||
      r.band[0] < 0 ||
      r.band[1] <= r.band[0] ||
      !["drawing", "manufacturer"].includes(r.targetSource) ||
      !["measured", "ai"].includes(r.method) ||
      ![r.beforeMm, r.afterMm, r.targetWidthMm, r.sourceWidthMm].every(
        (n) => Number.isFinite(n) && n > 0,
      ) ||
      Math.abs(r.afterMm - r.targetWidthMm) >=
        Math.abs(r.beforeMm - r.targetWidthMm)
    )
      return false;
  }
  validateParts(draft.parts, refs);
  return true;
}
function validCamera(c: CameraRecipe) {
  return (
    !!c &&
    hasId(c.id) &&
    hasId(c.modelRevision) &&
    typeof c.name === "string" &&
    finiteArray(c.position, 3) &&
    finiteArray(c.cameraTarget, 3) &&
    finiteArray(c.up, 3) &&
    Math.hypot(...c.up) > 0 &&
    c.position.some((v, i) => v !== c.cameraTarget[i]) &&
    ["perspective", "orthographic"].includes(c.projection) &&
    Number.isFinite(c.near) &&
    c.near > 0 &&
    Number.isFinite(c.far) &&
    c.far > c.near &&
    Number.isFinite(c.orthoHeight) &&
    c.orthoHeight > 0 &&
    Number.isFinite(c.fov) &&
    c.fov > 0 &&
    c.fov < 180 &&
    Number.isInteger(c.width) &&
    c.width > 0 &&
    c.width <= 8192 &&
    Number.isInteger(c.height) &&
    c.height > 0 &&
    c.height <= 8192 &&
    c.width * c.height <= 16777216 &&
    ["studio", "daylight", "evening"].includes(c.light) &&
    typeof c.background === "string" &&
    /^#[0-9a-f]{6}$/i.test(c.background)
  );
}
function validRefs(refs: ReferenceView[]) {
  return distinctIds(refs) && refs.every(validReference);
}
function validFeatures(features: string[]) {
  return (
    Array.isArray(features) && features.every((v) => typeof v === "string")
  );
}
/** A broken or future model should never be silently rewritten during canvas normalization. */
export function validStoredModel(value: unknown): value is PromoModel {
  try {
    if (!value || typeof value !== "object") return false;
    const s = value as PromoSubject;
    if (
      (s.instruction !== undefined && typeof s.instruction !== "string") ||
      !validRefs(s.references) ||
      !validDraft(s.draft, s.references) ||
      !validFeatures(s.features) ||
      !distinctIds(s.revisions) ||
      !distinctIds(s.cameras)
    )
      return false;
    const revisionIds = new Set(s.revisions.map((r) => r.id));
    return (
      (!s.activeRevision || revisionIds.has(s.activeRevision)) &&
      s.revisions.every(
        (r) =>
          typeof r.name === "string" &&
          validRefs(r.references) &&
          validFeatures(r.features) &&
          validDraft(r.draft, r.references),
      ) &&
      s.cameras.every((c) => validCamera(c) && revisionIds.has(c.modelRevision))
    );
  } catch {
    return false;
  }
}
