import { expect, it, vi } from "vitest";
import { createReference } from "./types";
import { proposePromo } from "../commands";
import { resolvePhotoCamera } from "./referenceCameraEstimate";

vi.mock("../commands", () => ({ proposePromo: vi.fn() }));
const photo = createReference(
  "unassigned",
  { assetId: "image", path: "input.png" },
  832,
  760,
);
const pose = {
  azimuth: 32,
  elevation: 8,
  bounds: [0.04, 0.34, 0.97, 0.82] as [number, number, number, number],
};
it("asks for missing pose using the already prepared primary photo", async () => {
  vi.mocked(proposePromo).mockResolvedValueOnce({ camera: pose });
  const result = await resolvePhotoCamera(
    photo,
    "prepared.png",
    undefined,
    new AbortController().signal,
  );
  expect(result).toEqual(pose);
  expect(proposePromo).toHaveBeenLastCalledWith(
    "model",
    expect.any(String),
    expect.objectContaining({
      task: "estimate_reference_camera",
      imageSize: [832, 760],
    }),
    ["prepared.png"],
    undefined,
    undefined,
    undefined,
  );
});
it("uses an existing pose or drawing direction without another inference", async () => {
  vi.mocked(proposePromo).mockClear();
  const signal = new AbortController().signal;
  expect(await resolvePhotoCamera(photo, "p", pose, signal)).toEqual(pose);
  expect(
    await resolvePhotoCamera(
      { ...photo, direction: "right" },
      "p",
      undefined,
      signal,
    ),
  ).toBeUndefined();
  expect(proposePromo).not.toHaveBeenCalled();
});
it("declines geometry feedback when the photograph could not be registered", async () => {
  vi.mocked(proposePromo).mockResolvedValueOnce({ camera: null });
  await expect(
    resolvePhotoCamera(photo, "p", undefined, new AbortController().signal),
  ).rejects.toThrow("photoCameraUnavailable");
});
