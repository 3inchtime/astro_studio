import { describe, expect, it } from "vitest";
import { parseSculptureManifest } from "./sculptureFiles";

const manifest = {
  version: 1,
  target: [0, 0.5, 0],
  height: 1.5,
  views: ["a.png", "b.png", "c.png"].map((file, i) => ({
    file,
    azimuth: i * 120,
    elevation: 15,
  })),
};
describe("registered sculpture views", () => {
  it("uses filenames and the common frame from the manifest", () => {
    expect(parseSculptureManifest(manifest)).toEqual({
      frame: { target: [0, 0.5, 0], height: 1.5 },
      views: manifest.views,
    });
  });
  it.each([
    { height: 0 },
    { version: 2 },
    { target: [0, 0] },
    { views: manifest.views.slice(0, 2) },
    { views: [manifest.views[0], ...manifest.views] },
    {
      views: [
        { ...manifest.views[0], file: "../a.png" },
        ...manifest.views.slice(1),
      ],
    },
    {
      views: [
        { ...manifest.views[0], elevation: 100 },
        ...manifest.views.slice(1),
      ],
    },
    {
      views: [
        { ...manifest.views[0], azimuth: 480 },
        ...manifest.views.slice(1),
      ],
    },
  ])("rejects ambiguous or unusable calibration", (override) => {
    expect(() => parseSculptureManifest({ ...manifest, ...override })).toThrow(
      "invalidSculptureManifest",
    );
  });
});
