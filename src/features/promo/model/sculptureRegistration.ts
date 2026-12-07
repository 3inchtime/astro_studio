import type { Vec3 } from "./types";

export interface RegisteredAngle {
  file: string;
  azimuth: number;
  elevation: number;
}
export interface RegisteredFrame {
  target: Vec3;
  height: number;
}
export interface SculptureRegistration {
  partId: string;
  frame: RegisteredFrame;
  views: (RegisteredAngle & { image: { assetId: string; path: string } })[];
}

function validFrame(frame: RegisteredFrame | undefined) {
  return (
    !!frame &&
    Number.isFinite(frame.height) &&
    frame.height > 0 &&
    Array.isArray(frame.target) &&
    frame.target.length === 3 &&
    frame.target.every(Number.isFinite)
  );
}

function validAngles(views: RegisteredAngle[] | undefined) {
  if (!Array.isArray(views) || views.length < 3 || views.length > 16)
    return false;
  const names = new Set<string>(),
    angles = new Set<string>();
  for (const view of views) {
    if (
      !view ||
      typeof view.file !== "string" ||
      !/^[^/\\\x00-\x1f]+\.png$/i.test(view.file) ||
      !Number.isFinite(view.azimuth) ||
      !Number.isFinite(view.elevation) ||
      Math.abs(view.elevation) > 90
    )
      return false;
    const azimuth =
      Math.abs(view.elevation) === 90 ? 0 : ((view.azimuth % 360) + 360) % 360;
    const angle = azimuth + "," + view.elevation;
    if (names.has(view.file) || angles.has(angle)) return false;
    names.add(view.file);
    angles.add(angle);
  }
  return true;
}

export function parseSculptureManifest(value: unknown): {
  frame: RegisteredFrame;
  views: RegisteredAngle[];
} {
  const manifest = value as
    | (RegisteredFrame & { version: number; views: RegisteredAngle[] })
    | null;
  if (
    manifest?.version !== 1 ||
    !validFrame(manifest) ||
    !validAngles(manifest.views)
  )
    throw new Error("invalidSculptureManifest");
  return {
    frame: { target: manifest.target, height: manifest.height },
    views: manifest.views.map(({ file, azimuth, elevation }) => ({
      file,
      azimuth,
      elevation,
    })),
  };
}

export function validSculptureRegistration(value: SculptureRegistration) {
  return (
    !!value &&
    typeof value.partId === "string" &&
    !!value.partId &&
    validFrame(value.frame) &&
    validAngles(value.views) &&
    value.views.every(
      (v) =>
        typeof v.image?.assetId === "string" &&
        !!v.image.assetId &&
        typeof v.image.path === "string",
    )
  );
}
