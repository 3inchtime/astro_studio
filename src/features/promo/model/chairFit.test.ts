import { Box3, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildGeometry, disposeObject } from "./buildScene";
import { createReference, type Direction } from "./types";
import { silhouetteMask } from "./silhouette";
import { fitChairFromViews, hasThreePlanes } from "./chairFit";

function sample(direction: Direction, width: number, height: number) {
  const view = createReference(
    direction,
    { assetId: direction, path: direction },
    100,
    100,
  );
  const pixels = new Uint8ClampedArray(100 * 100 * 4);
  for (let y = 10; y < height + 10; y++)
    for (let x = 10; x < width + 10; x++) pixels[(y * 100 + x) * 4 + 3] = 255;
  return {
    view,
    mask: silhouetteMask({ width: 100, height: 100, data: pixels }),
  };
}

it("fits editable tube parts to the three original silhouettes and uses the measured ruler", () => {
  const views = [
    sample("front", 55, 80),
    sample("right", 50, 80),
    sample("top", 55, 50),
  ];
  views[0].view.ruler = { a: [10, 90], b: [65, 90], length: 550 };
  expect(
    hasThreePlanes([
      views[0].view,
      views[1].view,
      { ...views[0].view, direction: "rear" },
    ]),
  ).toBe(false);
  const result = fitChairFromViews(views);
  expect(result.unit).toBe("mm");
  expect(result.viewScales).toEqual(
    Object.fromEntries(views.map(({ view }) => [view.id, 10])),
  );
  expect(result.parts.filter((p) => p.kind === "tube").length).toBeGreaterThan(
    0,
  );
  const object = buildGeometry(result.parts);
  const size = new Box3().setFromObject(object, true).getSize(new Vector3());
  expect(size.x).toBeCloseTo(550, 0);
  expect(size.y).toBeCloseTo(800, 0);
  expect(size.z).toBeCloseTo(500, 0);
  disposeObject(object);
});
