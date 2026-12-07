import { Box3, Mesh, Vector3 } from "three";
import { buildGeometry, disposeObject, orientedModel } from "./buildScene";
import {
  boundsDistanceSquared,
  contactSurface,
  surfaceGap,
} from "./contactSurface";
import {
  fixedEvidence,
  type ModelDraft,
  type ModelPart,
  type Vec3,
} from "./types";

export interface ContactCheck {
  id: string;
  partId: string;
  instance: number;
  kind: "tire-ground" | "ground-clearance" | "attachment";
  /** Signed height above the support plane, or nonnegative solid-to-solid gap. */
  deviation: number;
  tolerance: number;
  /** Oriented, scaled model coordinates before display grounding. */
  point: Vec3;
  target: Vec3;
  targetPartId?: string;
  targetInstance?: number;
  /** Absolute, parent-local values. Apply related mirror parts in the same edit. */
  suggestedPosition?: Vec3;
  relatedPositions?: { partId: string; position: Vec3 }[];
}

function role(part: ModelPart) {
  const name = (part.name + " " + part.id)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[_-]/g, " ");
  if (/mirror|后视镜|後視鏡|倒车镜|倒車鏡/.test(name)) {
    if (
      /stalk|arm\b|mount|stem|bracket|support|支架|底座|支臂|镜杆|鏡桿/.test(
        name,
      )
    )
      return "mount";
    if (/glass|face\b|lens|镜面|鏡面/.test(name)) return "glass";
    return "mirror";
  }
  if (
    /(?:\bfront\b.*\blip\b|\blip\b.*\bfront\b|\bsplitter\b)|前唇|前分流器/.test(
      name,
    )
  )
    return "lip";
  if (
    /\b(spare|steering|arch|well|liner|trim|cover|hub|cap|rim|spoke|brake|rack|carrier|tread|sidewall)\b|备胎|備胎|轮拱|輪拱|方向盘|方向盤|轮毂|輪轂|轮眉|輪眉|胎纹|胎紋/.test(
      name,
    )
  )
    return "other";
  if (/\b(tires?|tyres?|wheels?)\b|轮胎|輪胎|车轮|車輪/.test(name))
    return "tire";
  if (
    /\b(front|nose)\b.*\b(fascia|bumper)\b|前保险杠|前保險桿|前杠|前槓/.test(
      name,
    )
  )
    return "fascia";
  if (
    /\bdoor(s|skin)?\b|\ba pillar\b|\bcabin shell\b|车门|車門|前柱|座舱外壳|座艙外殼/.test(
      name,
    ) &&
    !/handle|latch|hinge|decal|glass|把手|铰链|鉸鏈/.test(name)
  )
    return "skin";
  if (
    /\b(body|bodyshell|carbody|chassis|fuselage)\b|车身|車身|底盘|底盤/.test(
      name,
    ) &&
    !/\b(side|decal|stripe|molding|panel|vent)\b/.test(name)
  )
    return "body";
  return "other";
}

interface Instance {
  part: ModelPart;
  index: number;
  mesh: Mesh;
  role: ReturnType<typeof role>;
  bottom: Vector3;
  height: number;
  bounds: Box3;
  surface?: ReturnType<typeof contactSurface>;
}
function snapshot(draft: ModelDraft) {
  const { object } = orientedModel(buildGeometry(draft.parts), draft);
  const parts = new Map(draft.parts.map((p) => [p.id, p]));
  const instances: Instance[] = [];
  const counts = new Map<string, number>();
  const vertex = new Vector3();
  object.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const part = parts.get(node.userData.partId);
    if (!part) return;
    const index = counts.get(part.id) ?? 0;
    counts.set(part.id, index + 1);
    const vertices = node.geometry.getAttribute("position");
    const bottom = new Vector3(0, Infinity, 0);
    const bounds = new Box3();
    for (let i = 0; i < vertices.count; i++) {
      vertex.fromBufferAttribute(vertices, i).applyMatrix4(node.matrixWorld);
      if (vertex.y < bottom.y) bottom.copy(vertex);
      bounds.expandByPoint(vertex);
    }
    if (Number.isFinite(bottom.y))
      instances.push({
        part,
        index,
        mesh: node,
        role: role(part),
        bottom,
        height: bounds.max.y - bottom.y,
        bounds,
      });
  });
  return { object, instances };
}
function median(values: number[]) {
  values.sort((a, b) => a - b);
  return (
    (values[Math.floor((values.length - 1) / 2)] +
      values[Math.floor(values.length / 2)]) /
    2
  );
}
/** Fit the horizontal plane supported by the most original tires. An equal
 * split between axles prefers the nominal origin, then the lower axle. */
function supportPlane(tires: Instance[], tolerance: number) {
  const heights = tires.map((tire) => tire.bottom.y).sort((a, b) => a - b);
  const candidates = [0, ...heights].sort((a, b) => a - b);
  let lower = 0,
    upper = 0,
    maxCount = 0,
    ground = 0;
  for (const y of candidates) {
    while (lower < heights.length && heights[lower] < y - tolerance) lower++;
    while (upper < heights.length && heights[upper] <= y + tolerance) upper++;
    const count = upper - lower;
    if (count > maxCount || (count === maxCount && y === 0)) {
      maxCount = count;
      ground = y;
    }
  }
  return ground;
}
function meshGap(a: Instance, b: Instance) {
  return surfaceGap(
    (a.surface ??= contactSurface(a.mesh)),
    (b.surface ??= contactSurface(b.mesh)),
  );
}
/** Search nearby instances first; repeated accessories can share many possible mates. */
function nearestMate(item: Instance, mates: Instance[]) {
  const byDistance = mates
    .map((mate) => ({
      mate,
      bound: boundsDistanceSquared(item.bounds, mate.bounds),
    }))
    .sort((a, b) => a.bound - b.bound);
  let best: { mate: Instance; gap: ReturnType<typeof meshGap> } | undefined;
  for (const { mate, bound } of byDistance) {
    if (best && bound >= best.gap.distance * best.gap.distance) break;
    const gap = meshGap(item, mate);
    if (
      Number.isFinite(gap.distance) &&
      (!best || gap.distance < best.gap.distance)
    )
      best = { mate, gap };
  }
  return best;
}
function localPosition(item: Instance, delta: Vector3): Vec3 {
  // Mesh -> named part group -> parent group (or model root).
  const parent = item.mesh.parent!.parent!;
  const world = item.mesh.parent!.getWorldPosition(new Vector3()).add(delta);
  return parent.worldToLocal(world).toArray();
}
function side(part: ModelPart) {
  const name = (part.name + " " + part.id).toLowerCase().replace(/[_-]/g, " ");
  return /\bleft\b|左/.test(name)
    ? "left"
    : /\bright\b|右/.test(name)
      ? "right"
      : undefined;
}
function sameSide(a: Instance, b: Instance) {
  const left = side(a.part),
    right = side(b.part);
  return !left || !right || left === right;
}

const instanceKey = (i: Instance) => JSON.stringify([i.part.id, i.index]);
function isVehicle(draft: ModelDraft) {
  if (draft.source) return false;
  const roles = draft.parts.map(role);
  return (
    roles.includes("tire") &&
    roles.some((r) => r === "body" || r === "lip" || r === "fascia")
  );
}

/** Ground datum and matching tolerance are fixed for an entire refinement run. */
export function createContactInspector(
  initial: ModelDraft,
): (draft: ModelDraft) => ContactCheck[] {
  const vehicle = vehicleContactInspector(initial);
  const tolerances = new Map<string, number>();
  function measure(draft: ModelDraft) {
    if (!draft.parts.some((p) => p.connectsTo?.length)) return [];
    const { object, instances } = snapshot(draft);
    try {
      const checks: ContactCheck[] = [];
      for (const item of instances) {
        for (const targetId of item.part.connectsTo ?? []) {
          const nearest = nearestMate(
            item,
            instances.filter((other) => other.part.id === targetId),
          );
          if (!nearest) continue;
          const { mate, gap } = nearest;
          const id = JSON.stringify([
            "declared",
            item.part.id,
            item.index,
            targetId,
          ]);
          const tolerance =
            tolerances.get(id) ??
            Math.max(
              1e-8,
              0.01 *
                Math.min(
                  item.bounds.getSize(new Vector3()).length(),
                  mate.bounds.getSize(new Vector3()).length(),
                ),
            );
          tolerances.set(id, tolerance);
          checks.push({
            id,
            kind: "attachment",
            partId: item.part.id,
            instance: item.index,
            targetPartId: targetId,
            targetInstance: mate.index,
            deviation: gap.distance,
            tolerance,
            point: gap.point.toArray(),
            target: gap.target.toArray(),
          });
        }
      }
      return checks;
    } finally {
      disposeObject(object);
    }
  }
  return (draft) => [...vehicle(draft), ...measure(draft)];
}

function vehicleContactInspector(
  initial: ModelDraft,
): (draft: ModelDraft) => ContactCheck[] {
  if (!isVehicle(initial)) return () => [];
  const start = snapshot(initial);
  const tires = start.instances.filter((i) => i.role === "tire");
  if (!tires.length) {
    disposeObject(start.object);
    return () => [];
  }
  const tolerance = median(tires.map((i) => i.height)) * 0.01;
  const ground = supportPlane(tires, tolerance);
  const initialClearance = new Set(
    start.instances
      .filter((i) => i.role !== "tire" && i.bottom.y < ground - tolerance)
      .map(instanceKey),
  );
  disposeObject(start.object);
  return (draft) => {
    if (!isVehicle(draft)) return [];
    const { object, instances } = snapshot(draft);
    try {
      const checks: ContactCheck[] = [];
      const bodies = instances.filter((i) => i.role === "body");
      const mounts = instances.filter((i) => i.role === "mount");
      const mirrors = instances.filter((i) => i.role === "mirror");
      // A trim panel may transmit contact only if its own geometry reaches the shell.
      const supportedPanels = instances.filter(
        (i) =>
          (i.role === "fascia" || i.role === "skin") &&
          bodies.some(
            (body) =>
              boundsDistanceSquared(i.bounds, body.bounds) <=
                tolerance * tolerance && meshGap(i, body).distance <= tolerance,
          ),
      );
      const stalkMates = [
        ...bodies,
        ...supportedPanels.filter((i) => i.role === "skin"),
      ];
      const lipMates = [
        ...bodies,
        ...supportedPanels.filter((i) => i.role === "fascia"),
      ];
      const chain = new Map<Instance, Instance>();
      const attached = new Map<ContactCheck, Instance>();
      for (const item of instances) {
        const { part, index, bottom } = item;
        const deviation = bottom.y - ground;
        if (
          item.role === "tire" ||
          deviation < -tolerance ||
          initialClearance.has(instanceKey(item))
        ) {
          const kind =
            item.role === "tire" ? "tire-ground" : "ground-clearance";
          const check: ContactCheck = {
            id: JSON.stringify([kind, part.id, index]),
            kind,
            partId: part.id,
            instance: index,
            deviation,
            tolerance,
            point: bottom.toArray(),
            target: [bottom.x, ground, bottom.z],
          };
          // Moving a standalone tire can separate independent rim, hub and brake siblings.
          if (
            part.repeat === 1 &&
            item.role !== "body" &&
            !fixedEvidence(part.parameterEvidence.position) &&
            !(
              item.role === "tire" &&
              draft.parts.some((p) =>
                /rim|hub|spoke|brake|轮毂|輪轂|辐条|輻條/i.test(
                  p.name + " " + p.id,
                ),
              )
            )
          )
            check.suggestedPosition = localPosition(
              item,
              new Vector3(0, -deviation, 0),
            );
          checks.push(check);
        }
        let mates: Instance[];
        if (item.role === "mount")
          mates = stalkMates.filter((m) => sameSide(item, m));
        else if (item.role === "mirror") {
          const stalks = mounts.filter((m) => sameSide(item, m));
          mates = stalks.length
            ? stalks
            : stalkMates.filter((m) => sameSide(item, m));
        } else if (item.role === "glass")
          mates = mirrors.filter((m) => sameSide(item, m));
        else if (item.role === "lip") mates = lipMates;
        else continue;
        const nearest = nearestMate(item, mates);
        if (!nearest) continue;
        const { gap: best, mate } = nearest;
        chain.set(item, mate);
        const check: ContactCheck = {
          id: JSON.stringify(["attachment", part.id, index]),
          kind: "attachment",
          partId: part.id,
          instance: index,
          deviation: best.distance,
          tolerance,
          point: best.point.toArray(),
          target: best.target.toArray(),
          targetPartId: mate.part.id,
          targetInstance: mate.index,
        };
        checks.push(check);
        if (check.deviation > tolerance) attached.set(check, item);
      }
      for (const [check, item] of attached) {
        // A repeated part shares one transform. Moving it for one mate could detach another copy.
        if (item.part.repeat !== 1) continue;
        const moving = new Set([item]);
        for (const child of chain.keys()) {
          let parent = chain.get(child);
          while (parent && parent !== item) parent = chain.get(parent);
          if (parent === item) moving.add(child);
        }
        const delta = new Vector3(...check.target).sub(
          new Vector3(...check.point),
        );
        const related: { partId: string; position: Vec3 }[] = [];
        let safe = true;
        for (const child of moving) {
          if (child === item) continue;
          // Child groups inherit the movement if their ancestor is also being moved.
          if (
            [...moving].some(
              (parent) =>
                parent !== child &&
                parent.mesh.parent!.getObjectById(child.mesh.id),
            )
          )
            continue;
          if (child.part.repeat !== 1) {
            safe = false;
            break;
          }
          related.push({
            partId: child.part.id,
            position: localPosition(child, delta),
          });
        }
        if (safe) {
          check.suggestedPosition = localPosition(item, delta);
          if (related.length) check.relatedPositions = related;
        }
      }
      return checks;
    } finally {
      disposeObject(object);
    }
  };
}
