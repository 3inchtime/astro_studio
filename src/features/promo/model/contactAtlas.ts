import {
  Box3,
  Mesh,
  OrthographicCamera,
  Vector3,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";
import type { ContactCheck } from "./vehicleContacts";

const PANEL_WIDTH = 384;
const PANEL_HEIGHT = 192;
const CAPTION = 28;

export function renderContactAtlas(
  renderer: WebGLRenderer,
  scene: Scene,
  object: Object3D,
  checks: readonly ContactCheck[],
  initialBounds: Box3,
) {
  if (!checks.length) throw new Error("emptyContactAtlas");
  const atlas = document.createElement("canvas");
  atlas.width = 2 * PANEL_WIDTH;
  atlas.height = checks.length * (PANEL_HEIGHT + CAPTION);
  const ctx = atlas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  renderer.setSize(PANEL_WIDTH, PANEL_HEIGHT, false);
  const modelCenter = initialBounds.getCenter(new Vector3());
  const modelDepth = initialBounds.getSize(new Vector3()).length();
  // buildGeometry places each part's repeated meshes directly in its own group.
  const meshes = new Map<string, Mesh[]>();
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const partId: string = child.userData.partId;
    let instances = meshes.get(partId);
    if (!instances) meshes.set(partId, (instances = []));
    instances.push(child);
  });

  for (const [row, check] of checks.entries()) {
    const part = meshes.get(check.partId)?.[check.instance];
    const counterpart = check.targetPartId
      ? meshes.get(check.targetPartId)?.[check.targetInstance ?? 0]
      : undefined;
    for (const instances of meshes.values()) {
      for (const mesh of instances)
        mesh.visible = mesh === part || mesh === counterpart;
    }

    const point = new Vector3(...check.point);
    const target = new Vector3(...check.target);
    const center = point.clone().lerp(target, 0.5);
    const span = Math.max(
      point.distanceTo(target) * 1.6,
      check.tolerance * 60,
      1e-8,
    );
    const halfWidth = (span * PANEL_WIDTH) / PANEL_HEIGHT / 2;
    const distance = modelDepth + span * 2;
    const outward = Math.atan2(
      center.x - modelCenter.x,
      center.z - modelCenter.z,
    );
    const ground = check.kind !== "attachment";
    // Look across the measured gap in the first panel so the separation is visible in profile.
    let profileAngle = outward - Math.PI / 4;
    const dx = point.x - target.x;
    const dz = point.z - target.z;
    if (!ground && Math.hypot(dx, dz) > span * 1e-8) {
      profileAngle = Math.atan2(dx, dz) + Math.PI / 2;
      if (Math.cos(profileAngle - outward) < 0) profileAngle += Math.PI;
    }
    const y = row * (PANEL_HEIGHT + CAPTION);
    for (const [column, angle] of [
      profileAngle,
      profileAngle + Math.PI / 2,
    ].entries()) {
      // Horizontal ground views project the real world support plane to one scanline.
      const rise = ground || column === 0 ? 0 : -0.18;
      const direction = new Vector3(
        Math.sin(angle),
        rise,
        Math.cos(angle),
      ).normalize();
      const camera = new OrthographicCamera(
        -halfWidth,
        halfWidth,
        span / 2,
        -span / 2,
        0,
        2 * distance,
      );
      camera.position.copy(center).addScaledVector(direction, distance);
      camera.lookAt(center);
      camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
      const x = column * PANEL_WIDTH;
      ctx.drawImage(renderer.domElement, x, y);
      if (ground) {
        const level =
          ((1 - target.clone().project(camera).y) * PANEL_HEIGHT) / 2;
        ctx.fillStyle = "rgba(91,113,104,0.10)";
        ctx.fillRect(x, y + level, PANEL_WIDTH, PANEL_HEIGHT - level);
        ctx.fillStyle = "rgba(63,81,73,0.65)";
        ctx.fillRect(x, y + level, PANEL_WIDTH, 1);
      }
    }
    const captionY = y + PANEL_HEIGHT;
    ctx.fillStyle = "#f4f6f2";
    ctx.fillRect(0, captionY, atlas.width, CAPTION);
    ctx.fillStyle = "#202322";
    ctx.font = "15px sans-serif";
    ctx.textBaseline = "middle";
    const subject = `${check.partId}[${check.instance}]`;
    const support = check.targetPartId
      ? ` / ${check.targetPartId}[${check.targetInstance ?? 0}]`
      : "";
    ctx.fillText(
      `${subject}   ${check.kind}${support}`,
      8,
      captionY + CAPTION / 2,
      atlas.width - 16,
    );
  }
  return atlas.toDataURL("image/png");
}
