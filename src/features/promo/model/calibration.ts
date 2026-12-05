import { fixedEvidence, hasConfirmedDirection } from "./types";
import type {
  ModelDraft,
  ModelPart,
  Axis,
  Direction,
  Evidence,
  ReferenceView,
  Vec2,
  Vec3,
} from "./types";
export function orientedSize(ref: ReferenceView): Vec2 {
  const [, , w, h] = ref.crop;
  return ref.quarterTurns % 2 ? [h, w] : [w, h];
}
export function calibrate(ref: ReferenceView): number | null {
  if (ref.projection === "sketch" || !ref.ruler) return null;
  const { a, b, length } = ref.ruler;
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return span > 0 && length > 0 && Number.isFinite(length / span)
    ? length / span
    : null;
}
export function imageToWorld(
  ref: ReferenceView,
  point: Vec2,
  scale = calibrate(ref) ?? 1,
): Vec3 {
  const x = (point[0] - ref.origin[0]) * scale,
    y = (ref.origin[1] - point[1]) * scale;
  switch (ref.direction) {
    case "right":
      return [0, y, -x];
    case "left":
      return [0, y, x];
    case "rear":
      return [-x, y, 0];
    case "top":
    case "plan":
      return [x, 0, -y];
    default:
      return [x, y, 0];
  }
}
export function scaleConflicts(
  first: number,
  second: number,
  tolerance = 0.03,
) {
  return (
    Math.abs(first - second) >
    Math.max(Math.abs(first), Math.abs(second), 1e-9) * tolerance
  );
}
export function reviseTransform(
  ref: ReferenceView,
  changes: Partial<Pick<ReferenceView, "crop" | "quarterTurns" | "mirrored">>,
): ReferenceView {
  const next = {
    ...ref,
    ...changes,
    ruler: undefined,
    modelUnitsPerPixel: undefined,
  };
  const [w, h] = orientedSize(next);
  return { ...next, origin: [w / 2, h], originMarked: undefined };
}
export function imageTransform(
  ref: ReferenceView,
  ctx: CanvasRenderingContext2D,
) {
  const [width, height] = orientedSize(ref);
  ctx.translate(width / 2, height / 2);
  if (ref.mirrored) ctx.scale(-1, 1);
  ctx.rotate((ref.quarterTurns * Math.PI) / 2);
}

export function cropFromPoints(
  ref: ReferenceView,
  a: Vec2,
  b: Vec2,
): ReferenceView["crop"] {
  const [ow, oh] = orientedSize(ref),
    [left, top, w, h] = ref.crop;
  function original(p: Vec2): Vec2 {
    const x = (p[0] - ow / 2) * (ref.mirrored ? -1 : 1),
      y = p[1] - oh / 2,
      angle = (-ref.quarterTurns * Math.PI) / 2;
    return [
      Math.max(
        left,
        Math.min(
          left + w,
          Math.round(left + w / 2 + x * Math.cos(angle) - y * Math.sin(angle)),
        ),
      ),
      Math.max(
        top,
        Math.min(
          top + h,
          Math.round(top + h / 2 + x * Math.sin(angle) + y * Math.cos(angle)),
        ),
      ),
    ];
  }
  const p = original(a),
    q = original(b);
  const rect: ReferenceView["crop"] = [
    Math.min(p[0], q[0]),
    Math.min(p[1], q[1]),
    Math.abs(q[0] - p[0]),
    Math.abs(q[1] - p[1]),
  ];
  if (rect[2] < 2 || rect[3] < 2) throw new Error("invalidSize");
  return rect;
}

/** Preserve the fitted shape while invalidating measurements tied to the old projection. */
export function clearViewObservations(
  draft: ModelDraft,
  viewId: string,
): ModelDraft {
  const next = structuredClone(draft);
  for (const part of next.parts) {
    for (const evidence of [
      part.evidence,
      ...Object.values(part.parameterEvidence),
      ...Object.values(part.axisEvidence ?? {}),
    ]) {
      if (evidence?.kind !== "observed" || evidence.viewId !== viewId) continue;
      evidence.kind = "inferred";
      delete evidence.viewId;
      delete evidence.point;
    }
  }
  return next;
}

export function fitPartToDrawing(
  draft: ModelDraft,
  partId: string,
  view: ReferenceView,
  a: Vec2,
  b: Vec2,
): ModelDraft {
  const updated = structuredClone(draft);
  const part = updated.parts.find((p) => p.id === partId);
  if (
    !part ||
    !hasConfirmedDirection(view) ||
    view.projection === "sketch" ||
    part.parentId ||
    part.rotation.some((n) => n !== 0) ||
    draft.heading !== 0 ||
    draft.scale !== 1 ||
    draft.upAxis !== "Y"
  )
    throw new Error("unaligned");
  const top = view.direction === "top" || view.direction === "plan",
    side = view.direction === "right" || view.direction === "left";
  const axisX = side ? 2 : 0,
    axisY = top ? 2 : 1;
  const px = Math.abs(a[0] - b[0]),
    py = Math.abs(a[1] - b[1]);
  if (px < 1 || py < 1) throw new Error("invalidSize");
  const absolute = calibrate(view);
  const scale =
    absolute ??
    view.modelUnitsPerPixel ??
    (fixedEvidence(part.axisEvidence?.[axisY === 1 ? "y" : "z"])
      ? part.dimensions[axisY] / py
      : part.dimensions[axisX] / px);
  if (absolute && draft.unit === "relative") {
    const factor = (px * absolute) / part.dimensions[axisX];
    for (const p of updated.parts) {
      for (const key of ["dimensions", "position", "step"] as const)
        p[key] = p[key].map((v) => v * factor) as Vec3;
      if (p.kind === "tube" && p.tube) p.tube.diameter *= factor;
    }
    updated.unit = "mm";
  }
  const center = imageToWorld(
    view,
    [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    scale,
  );
  part.dimensions[axisX] = px * scale;
  part.dimensions[axisY] = py * scale;
  part.position[axisX] = center[axisX];
  part.position[axisY] = center[axisY];
  const evidence: Evidence = { kind: "observed", viewId: view.id, point: a };
  part.evidence = evidence;
  part.parameterEvidence = {
    ...part.parameterEvidence,
    dimensions: evidence,
    position: evidence,
  };
  const keys = ["x", "y", "z"] as const;
  part.axisEvidence = {
    ...part.axisEvidence,
    [keys[axisX]]: evidence,
    [keys[axisY]]: evidence,
  };
  return updated;
}

/** Opposite and floor-plan views share a projection plane; neither adds the missing axis. */
export function missingOrthographicView(
  views: ReferenceView[],
): Direction | undefined {
  if (!views.length || !views.every(hasConfirmedDirection)) return;
  function plane(direction: ReferenceView["direction"]) {
    if (direction === "left" || direction === "right") return "side";
    if (direction === "top" || direction === "plan") return "top";
    return "front";
  }
  const planes = new Set(
    views
      .filter((v) => v.projection === "orthographic")
      .map((v) => plane(v.direction)),
  );
  if (planes.size >= 2) return;
  const known = planes.values().next().value ?? plane(views[0].direction);
  return known === "front" ? "right" : "front";
}

const coordinateAxes = ["x", "y", "z"] as const;
export function fitDimensionConflicts(
  before: ModelDraft,
  proposed: ModelDraft,
  partId: string,
): Axis[] {
  if (before.unit !== proposed.unit) return [];
  const original = before.parts.find((p) => p.id === partId);
  const fitted = proposed.parts.find((p) => p.id === partId);
  if (!original || !fitted) return [];
  return coordinateAxes.filter(
    (axis, i) =>
      fixedEvidence(original.axisEvidence?.[axis]) &&
      scaleConflicts(original.dimensions[i], fitted.dimensions[i]),
  );
}

/** Retaining an earlier dimension also retains its matching center and source drawing. */
export function chooseFitDimensions(
  proposed: ModelDraft,
  previous: ModelPart,
  retain: Axis[],
): ModelDraft {
  const result = structuredClone(proposed);
  const fitted = result.parts.find((p) => p.id === previous.id);
  if (!fitted) return result;
  fitted.axisEvidence ??= {};
  for (const axis of retain) {
    const index = coordinateAxes.indexOf(axis);
    fitted.dimensions[index] = previous.dimensions[index];
    fitted.position[index] = previous.position[index];
    fitted.axisEvidence[axis] = previous.axisEvidence?.[axis];
  }
  return result;
}
