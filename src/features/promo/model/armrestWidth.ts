import { Box3, Matrix3, Vector3 } from "three";
import { buildGeometry, disposeObject, orientedModel } from "./buildScene";
import { calibrate, orientedSize } from "./calibration";
import type { Mask } from "./silhouette";
import {
  fixedDimension,
  fixedEvidence,
  validateParts,
  type ModelDraft,
  type ModelPart,
  type ReferenceView,
  type Vec3,
} from "./types";

export type ArmrestBand = readonly [number, number];
export interface ArmrestMeasurement {
  band: [number, number];
  leftPx: number;
  rightPx: number;
  mmPerPixel: number;
  sourceWidthMm: number;
}

/** All input/output coordinates use the oriented crop, even when the mask was downsampled. */
export function measureArmrestBand(
  view: ReferenceView,
  mask: Mask,
  band: ArmrestBand,
): ArmrestMeasurement {
  if (view.projection !== "orthographic" || view.direction !== "front")
    throw new Error("unaligned");
  const mmPerPixel = calibrate(view);
  if (!mmPerPixel) throw new Error("scaleFirst");
  const [width, height] = orientedSize(view);
  const [top, bottom] = [...band].sort((a, b) => a - b);
  if (![top, bottom].every(Number.isFinite) || top < 0 || bottom > height)
    throw new Error("invalidSize");
  const y0 = Math.floor((top * mask.height) / height),
    y1 = Math.ceil((bottom * mask.height) / height);
  if (y1 - y0 < 3) throw new Error("noContour");
  const rows: { left: number; right: number }[] = [];
  for (let y = y0; y < y1; y++) {
    let left = mask.width,
      right = 0;
    for (let x = 0; x < mask.width; x++) {
      if (!mask.solid[y * mask.width + x]) continue;
      // Ignore isolated scan noise. A fine vertical outline may be only one pixel wide.
      const neighborY = y === y1 - 1 ? y - 1 : y + 1;
      let supported = false;
      for (
        let n = Math.max(0, x - 1);
        n <= Math.min(mask.width - 1, x + 1);
        n++
      ) {
        if (mask.solid[neighborY * mask.width + n]) supported = true;
      }
      if (!supported) continue;
      left = Math.min(left, x);
      right = x + 1;
    }
    if (right - left >= 3) rows.push({ left, right });
  }
  if (rows.length < Math.max(3, Math.ceil((y1 - y0) * 0.35)))
    throw new Error("noContour");
  function median(key: "left" | "right") {
    return rows.map((row) => row[key]).sort((a, b) => a - b)[
      Math.floor(rows.length / 2)
    ];
  }
  const left = median("left"),
    right = median("right");
  const tolerance = Math.max(1, Math.ceil((right - left) * 0.01));
  const consistent = rows.filter(
    (row) =>
      Math.abs(row.left - left) <= tolerance &&
      Math.abs(row.right - right) <= tolerance,
  );
  if (
    consistent.length < rows.length * 0.6 ||
    consistent.some((row) => row.left === 0 || row.right === mask.width)
  )
    throw new Error("noContour");
  const leftPx =
    (Math.min(...consistent.map((r) => r.left)) * width) / mask.width;
  const rightPx =
    (Math.max(...consistent.map((r) => r.right)) * width) / mask.width;
  return {
    band: [top, bottom],
    leftPx,
    rightPx,
    mmPerPixel,
    sourceWidthMm: (rightPx - leftPx) * mmPerPixel,
  };
}

function selectedArms(draft: ModelDraft, ids: readonly string[]) {
  if (draft.unit !== "mm") throw new Error("scaleFirst");
  if (
    draft.source ||
    !Number.isFinite(draft.heading) ||
    !Number.isFinite(draft.scale) ||
    draft.scale <= 0
  )
    throw new Error("unaligned");
  if (ids.length < 1 || ids.length > 2 || new Set(ids).size !== ids.length)
    throw new Error("invalidPart");
  const arms = ids.map((id) => draft.parts.find((p) => p.id === id));
  return arms.map((p) => {
    if (!p || p.kind !== "tube" || !p.tube) throw new Error("invalidPart");
    if (
      (ids.length === 1 &&
        (p.parentId ||
          p.rotation.some((angle) => angle % 360 !== 0) ||
          draft.upAxis !== "Y" ||
          draft.heading % 360 !== 0)) ||
      draft.parts.some((other) => other.parentId === p.id)
    )
      throw new Error("unaligned");
    if (
      p.repeat !== 1 &&
      !(
        p.repeat === 2 &&
        ids.length === 1 &&
        p.step[0] !== 0 &&
        p.step[1] === 0 &&
        p.step[2] === 0
      )
    )
      throw new Error("invalidPart");
    return p;
  });
}

/** Three.js measures every rendered vertex, including each repetition and the outside of the sweep. */
function armBounds(draft: ModelDraft, arms: ModelPart[]) {
  // Rebuild just the selected subassemblies and their ancestors in the same
  // frame as the rendered model. Unrelated meshes can be expensive to generate.
  const included = new Map(arms.map((arm) => [arm.id, arm]));
  const byId = new Map(draft.parts.map((part) => [part.id, part]));
  for (const arm of arms) {
    let id = arm.parentId;
    while (id && !included.has(id)) {
      const parent = byId.get(id);
      if (!parent) throw new Error("invalidPart");
      included.set(id, parent);
      id = parent.parentId;
    }
  }
  const geometry = buildGeometry([...included.values()]);
  try {
    const { object } = orientedModel(geometry, draft);
    object.updateMatrixWorld(true);
    const envelope = new Box3();
    const rails = arms
      .flatMap((p) => {
        const group = object.getObjectByName(p.id)!;
        // Part positions are expressed in the parent's frame; use only the
        // linear transform because this converts a displacement, not a point.
        const inverse = new Matrix3()
          .setFromMatrix4(group.parent!.matrixWorld)
          .invert();
        const worldXInParent = new Vector3(1, 0, 0).applyMatrix3(inverse);
        return group.children.map((mesh) => {
          const box = new Box3().setFromObject(mesh, true);
          envelope.union(box);
          return { id: p.id, box, worldXInParent };
        });
      })
      .sort((a, b) => a.box.min.x - b.box.min.x);
    if (rails.length === 2 && rails[0].box.max.x >= rails[1].box.min.x)
      throw new Error("invalidSize");
    return {
      rails,
      width: envelope.max.x - envelope.min.x,
      center: (envelope.min.x + envelope.max.x) / 2,
      bottom: envelope.min.y,
    };
  } finally {
    disposeObject(geometry);
  }
}

export function measureArmrestWidth(
  draft: ModelDraft,
  partIds: readonly string[],
) {
  return armBounds(draft, selectedArms(draft, partIds)).width;
}

/** Source is the chosen evidence. A model's suggested outside width must reduce independently measured error. */
export function fitArmrestWidth(
  draft: ModelDraft,
  partIds: readonly string[],
  sourceWidthMm: number,
  desiredWidthMm = sourceWidthMm,
) {
  if (
    ![sourceWidthMm, desiredWidthMm].every(
      (v) => Number.isFinite(v) && v > 0 && v <= 1e7,
    )
  )
    throw new Error("invalidSize");
  const arms = selectedArms(draft, partIds);
  const before = armBounds(draft, arms);
  const tolerance = Math.max(0.001, before.width * 1e-6);
  const initialError = Math.abs(before.width - sourceWidthMm);
  if (Math.abs(desiredWidthMm - sourceWidthMm) >= initialError - tolerance)
    throw new Error("armrestFitRejected");
  // The accepted outside-width measurement is recorded on draft.armrestReview.
  // Underlying positions and spans remain adjustable unless separately locked.
  let edited: ModelPart[];
  if (before.rails.length === 2) {
    const halfChange = (desiredWidthMm - before.width) / 2;
    edited = arms.map((p) => {
      if (
        fixedEvidence(p.parameterEvidence.position) ||
        (p.repeat === 2 && fixedEvidence(p.parameterEvidence.step))
      )
        throw new Error("fixedParameter");
      const side =
        p.repeat === 2
          ? -Math.sign(p.step[0])
          : p.id === before.rails[0].id
            ? -1
            : 1;
      const rail = before.rails.find((r) => r.id === p.id)!;
      const position = new Vector3(...p.position)
        .addScaledVector(rail.worldXInParent, side * halfChange)
        .toArray();
      if (p.repeat === 1) return { ...p, position };
      const step: Vec3 = [
        p.step[0] - (side * 2 * halfChange) / draft.scale,
        p.step[1],
        p.step[2],
      ];
      return { ...p, position, step };
    });
    // Keep both sides in their original order, including a pair with a negative repeat step.
    if (
      arms.length === 1 &&
      Math.sign(edited[0].step[0]) !== Math.sign(arms[0].step[0])
    )
      throw new Error("invalidSize");
  } else {
    const arm = arms[0];
    if (fixedDimension(arm, 0)) throw new Error("fixedParameter");
    const xs = arm.tube!.path.map((p) => p[0]);
    const span = Math.max(...xs) - Math.min(...xs);
    if (span < 1e-6) throw new Error("invalidPart");
    let proposal = arm,
      width = before.width;
    // Rounded bends can make the outside width slightly nonlinear in X.
    for (
      let pass = 0;
      pass < 6 && Math.abs(desiredWidthMm - width) > tolerance;
      pass++
    ) {
      const dimensions: Vec3 = [...proposal.dimensions];
      dimensions[0] += (desiredWidthMm - width) / (span * draft.scale);
      proposal = { ...proposal, dimensions };
      width = armBounds(draft, [proposal]).width;
    }
    edited = [proposal];
  }
  const after = armBounds(draft, edited);
  if (
    after.rails.some((rail, i) => rail.id !== before.rails[i].id) ||
    Math.abs(after.center - before.center) > tolerance ||
    Math.abs(after.width - desiredWidthMm) > tolerance ||
    Math.abs(after.width - sourceWidthMm) >= initialError - tolerance
  )
    throw new Error("armrestFitRejected");
  // A moved ground plane would move every other visible part. Inspect the unedited
  // library geometry only if the selected arms' lowest vertex actually moved.
  if (draft.grounded && Math.abs(after.bottom - before.bottom) > tolerance) {
    const others = draft.parts.filter((p) => !partIds.includes(p.id));
    if (others.length) {
      const object = buildGeometry(others);
      try {
        const bottom =
          new Box3().setFromObject(object, true).min.y * draft.scale;
        if (
          Math.abs(
            Math.min(bottom, before.bottom) - Math.min(bottom, after.bottom),
          ) > tolerance
        )
          throw new Error("unaligned");
      } finally {
        disposeObject(object);
      }
    }
  }
  const changed = new Map(edited.map((p) => [p.id, p]));
  const parts = draft.parts.map((p) => changed.get(p.id) ?? p);
  validateParts(parts);
  return {
    draft: { ...draft, parts },
    beforeMm: before.width,
    afterMm: after.width,
    sourceWidthMm,
  };
}
