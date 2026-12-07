import type { ModelPart, Vec3 } from "./types";

export interface Courtyard {
  plan: "circle" | "rectangle";
  floors: number;
  wingDepth: number;
}
export type CampusChange =
  | { field: "floorHeight"; value: number }
  | { field: "outerRadius"; value: number }
  | { field: "floorCount"; value: number }
  | { field: "rectangularPlan"; value: number; depth: number };

export function validateCourtyard(c: Courtyard | undefined, [w, h, d]: Vec3) {
  if (
    !c ||
    !["circle", "rectangle"].includes(c.plan) ||
    !Number.isInteger(c.floors) ||
    c.floors < 1 ||
    c.floors > 24 ||
    !Number.isFinite(c.wingDepth) ||
    c.wingDepth <= 0 ||
    c.wingDepth * 2.5 >= Math.min(w, d) ||
    (c.plan === "circle" && w !== d) ||
    h <= 0
  )
    throw new Error("invalidSize");
}
export function changeCourtyard(
  part: ModelPart,
  edit: CampusChange,
): ModelPart {
  if (part.kind !== "courtyard" || !part.courtyard)
    throw new Error("invalidPart");
  const next = structuredClone(part),
    c = next.courtyard!,
    dims = next.dimensions;
  const h = dims[1],
    n = edit.value;
  if (!Number.isFinite(n) || n <= 0 || n > 1e7) throw new Error("invalidSize");
  switch (edit.field) {
    case "floorHeight":
      dims[1] = n * c.floors;
      break;
    case "floorCount":
      dims[1] = (h * n) / c.floors;
      c.floors = n;
      break;
    case "outerRadius":
      if (c.plan !== "circle") throw new Error("invalidPart");
      dims[0] = dims[2] = 2 * n;
      break;
    case "rectangularPlan":
      if (!Number.isFinite(edit.depth) || edit.depth <= 0)
        throw new Error("invalidSize");
      dims[0] = n;
      dims[2] = edit.depth;
      c.plan = "rectangle";
      break;
  }
  if (dims.some((v) => v > 1e7)) throw new Error("invalidSize");
  validateCourtyard(c, dims);
  // Anchor the lower face, also for groups rotated in their parent frame.
  const lift = (dims[1] - h) / 2;
  if (lift) {
    const [x, y, z] = next.rotation.map((v) => (v * Math.PI) / 180);
    next.position[0] -= lift * Math.cos(y) * Math.sin(z);
    next.position[1] +=
      lift *
      (Math.cos(x) * Math.cos(z) - Math.sin(x) * Math.sin(y) * Math.sin(z));
    next.position[2] +=
      lift *
      (Math.sin(x) * Math.cos(z) + Math.cos(x) * Math.sin(y) * Math.sin(z));
  }
  next.axisEvidence = { ...part.axisEvidence };
  for (const [i, key] of (["x", "y", "z"] as const).entries())
    if (dims[i] !== part.dimensions[i])
      next.axisEvidence[key] = { kind: "user" };
  if (lift) next.parameterEvidence.position = { kind: "user" };
  if (c.plan !== part.courtyard.plan || c.floors !== part.courtyard.floors)
    next.parameterEvidence.courtyard = { kind: "user" };
  return next;
}
