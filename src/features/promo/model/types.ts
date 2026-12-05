// Coordinates use a right-handed Y-up frame. All six view directions share the subject origin.
export type Vec2 = readonly [number, number];
export type Vec3 = [number, number, number];
export type Axis = "x" | "y" | "z";
export type Direction = "front" | "right" | "left" | "rear" | "top" | "plan";
export type Shape = "box" | "cylinder" | "extrude" | "lathe" | "hull";
export type Primitive = "chair" | "building" | "bottle" | "block";

export interface ReferenceView {
  id: string;
  image: { assetId: string; path: string };
  direction: Direction;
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
  kind: "inferred" | "observed" | "user";
  viewId?: string;
  point?: Vec2;
}
export interface ModelPart {
  id: string;
  name: string;
  kind: Shape;
  parentId?: string;
  dimensions: Vec3;
  position: Vec3;
  rotation: Vec3; // degrees
  repeat: number;
  step: Vec3;
  color: string;
  hull?: { resolution: number; bits: string };
  profile: Vec2[]; // normalized XY outline or radius/height pairs
  evidence: Evidence;
  axisEvidence?: Partial<Record<"x" | "y" | "z", Evidence>>;
  parameterEvidence: Partial<
    Record<
      "dimensions" | "position" | "rotation" | "repeat" | "step" | "profile",
      Evidence
    >
  >;
}
export interface ModelDraft {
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
export function createReference(
  direction: Direction,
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
export function validateParts(
  parts: ModelPart[],
  references?: ReferenceView[],
) {
  if (!Array.isArray(parts) || parts.length > 150)
    throw new Error("complexity");
  const byId = new Map(parts.map((p) => [p.id, p]));
  if (byId.size !== parts.length) throw new Error("invalidPart");
  let total = 0;
  for (const p of parts) {
    if (
      !p ||
      typeof p.id !== "string" ||
      !p.id ||
      typeof p.name !== "string" ||
      !p.name.trim() ||
      !["box", "cylinder", "extrude", "lathe", "hull"].includes(p.kind)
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
      (!p.hull ||
        p.hull.resolution !== 24 ||
        p.hull.bits.length !== 2304 ||
        !/^[a-zA-Z0-9+/]+$/.test(p.hull.bits))
    )
      throw new Error("invalidPart");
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
    !["front", "rear", "right", "left", "top", "plan"].includes(
      ref.direction,
    ) ||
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
