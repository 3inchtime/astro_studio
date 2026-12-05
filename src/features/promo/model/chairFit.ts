import { Box3, Vector3 } from "three";
import { buildGeometry, disposeObject } from "./buildScene";
import {
  measureSilhouettes,
  type AxisSources,
  type HullSample,
} from "./silhouette";
import { templateParts } from "./templates";
import type { ModelStrings } from "./strings";
import type { ModelPart, ReferenceView, Vec3 } from "./types";

export function hasThreePlanes(refs: ReferenceView[]) {
  const directions = new Set(
    refs.filter((r) => r.projection === "orthographic").map((r) => r.direction),
  );
  return (
    (directions.has("front") || directions.has("rear")) &&
    (directions.has("right") || directions.has("left")) &&
    (directions.has("top") || directions.has("plan"))
  );
}

function chairBounds(parts: ModelPart[]) {
  const model = buildGeometry(parts);
  try {
    return new Box3().setFromObject(model, true);
  } finally {
    disposeObject(model);
  }
}

/** Fit the named chair parts to measured outside dimensions. Internal joints and the initial gauge are estimates. */
export function fitChairFromViews(
  samples: HullSample[],
  sources: AxisSources = {},
  labels?: ModelStrings,
) {
  if (!hasThreePlanes(samples.map((s) => s.view)))
    throw new Error("addReference");
  const { position, dimensions, conflicts, viewScales, unit } =
    measureSilhouettes(samples, sources);
  const parts = templateParts("tubeChair", labels);
  let bounds = chairBounds(parts);
  const size = new Vector3();
  const gaugeScale = dimensions[1] / bounds.getSize(size).y;
  // Set gauge once in the target units. Refine spans against the outside surfaces
  // because a constant circular cross-section contributes to their extents.
  for (let pass = 0; pass < 5; pass++) {
    const extent = bounds.getSize(size).toArray();
    const factors = dimensions.map((d, i) => d / extent[i]);
    if (pass && factors.every((factor) => Math.abs(factor - 1) < 0.0001)) break;
    for (const p of parts) {
      for (const key of ["dimensions", "position", "step"] as const)
        p[key] = p[key].map((n, i) => n * factors[i]) as Vec3;
      if (!pass && p.tube) p.tube.diameter *= gaugeScale;
    }
    bounds = chairBounds(parts);
  }
  const center = bounds.getCenter(size).toArray();
  for (const p of parts)
    p.position = p.position.map((n, i) => n + position[i] - center[i]) as Vec3;
  return { parts, unit, dimensions, conflicts, viewScales };
}
