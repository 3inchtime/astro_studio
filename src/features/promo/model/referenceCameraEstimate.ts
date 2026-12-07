import { proposePromo } from "../commands";
import { orientedSize } from "./calibration";
import { cancellable } from "./modelAbort";
import {
  parseReferenceCamera,
  type ReferenceCameraEstimate,
} from "./referenceCamera";
import { hasConfirmedDirection, type ReferenceView } from "./types";

/** A free-orbit viewport is not a registered photo view. Obtain a pose before
 * judging silhouette and contacts if the initial proposal omitted its estimate. */
export async function resolvePhotoCamera(
  view: ReferenceView,
  imagePath: string,
  estimate: ReferenceCameraEstimate | undefined,
  signal: AbortSignal,
  modelingServiceId?: string,
) {
  if (hasConfirmedDirection(view) && view.projection === "orthographic") return;
  if (estimate) return estimate;
  const response = await cancellable(signal, () =>
    proposePromo<{ camera: unknown }>(
      "model",
      "Estimate the camera looking at the primary object in this photograph. Assume its front is +Z, right is +X and up is +Y. " +
        "Azimuth is the camera position: 0 degrees sees the front, +90 sees the object's right flank, 180 sees its rear. " +
        "To disambiguate a front three-quarter view: if the nose projects LEFT of the tail the camera is at POSITIVE azimuth. " +
        "Elevation is the angle of the eye above the horizon, in degrees. Bound the entire visible object tightly; exclude shadows, scenery and reflections on the ground. " +
        "If you cannot identify its orientation or extent, return a null camera.",
      {
        task: "estimate_reference_camera",
        imageSize: orientedSize(view),
        responseSchema: {
          camera: {
            azimuth: "degrees",
            elevation: "degrees",
            bounds:
              "[left,top,right,bottom] normalized 0..1, origin at top-left",
          },
        },
      },
      [imagePath],
      undefined,
      undefined,
      modelingServiceId,
    ),
  );
  const camera = parseReferenceCamera(response?.camera);
  if (!camera) throw new Error("photoCameraUnavailable");
  return camera;
}
