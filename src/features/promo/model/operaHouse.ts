import { createPart, type ModelPart, type Vec2, type Vec3 } from "./types";

/** Exterior study in metres; convert to studio millimetres before returning. */
export function operaHouseParts() {
  const parts: ModelPart[] = [];
  function add(
    name: string,
    kind: ModelPart["kind"],
    size: Vec3,
    center: Vec3,
    color: string,
  ) {
    const p = createPart(kind, name);
    p.dimensions = size.map((n) => n * 1000) as Vec3;
    p.position = center.map((n) => n * 1000) as Vec3;
    p.color = color;
    parts.push(p);
    return p;
  }
  // Polygonal footprint studies, with the major stair on the landward edge.
  function terrace(
    name: string,
    outline: Vec2[],
    bottom: number,
    top: number,
    color: string,
  ) {
    const x = outline.map((p) => p[0]),
      z = outline.map((p) => p[1]),
      w = Math.max(...x) - Math.min(...x),
      d = Math.max(...z) - Math.min(...z);
    const cx = Math.min(...x) + w / 2,
      cz = Math.min(...z) + d / 2;
    const p = add(
      name,
      "extrude",
      [w, d, top - bottom],
      [cx, (top + bottom) / 2, cz],
      color,
    );
    p.profile = outline.map(([x, z]) => [(x - cx) / w, -(z - cz) / d]);
    p.rotation[0] = -90;
    return p;
  }
  terrace(
    "Harbour promenade",
    [
      [-59, -89],
      [46, -89],
      [59, -60],
      [57, 64],
      [36, 91],
      [-24, 94],
      [-58, 72],
    ],
    0,
    2.1,
    "#c2ab90",
  );
  const footprint: Vec2[] = [
    [-53, -56],
    [25, -56],
    [25, -73],
    [44, -73],
    [51, -56],
    [51, -39],
    [47, 61],
    [29, 77],
    [-24, 80],
    [-52, 60],
  ];
  terrace("Sandstone podium", footprint, 2.1, 10.7, "#a58067");
  terrace("Podium terrace", footprint, 10.7, 11.4, "#d2b89b");
  // The promenade facade steps back visually behind its masonry piers.
  function gallery(a: Vec2, b: Vec2, count: number) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz),
      yaw = (Math.atan2(dx, dz) * 180) / Math.PI;
    const nx = -dz / len,
      nz = dx / len;
    const x = (a[0] + b[0]) / 2,
      z = (a[1] + b[1]) / 2;
    const wall = add(
      "Promenade gallery",
      "box",
      [0.18, 3.35, len],
      [x + nx * 0.12, 5.45, z + nz * 0.12],
      "#484747",
    );
    wall.rotation[1] = yaw;
    const pier = add(
      "Sandstone gallery piers",
      "box",
      [0.56, 3.7, 1.02],
      [
        a[0] + dx / (2 * count) + nx * 0.3,
        5.48,
        a[1] + dz / (2 * count) + nz * 0.3,
      ],
      "#bc9b80",
    );
    pier.rotation[1] = yaw;
    pier.repeat = count;
    pier.step = [0, 0, (1000 * len) / count];
    const lintel = add(
      "Gallery lintel",
      "box",
      [0.72, 0.44, len],
      [x + nx * 0.27, 7.26, z + nz * 0.27],
      "#cfb298",
    );
    lintel.rotation[1] = yaw;
  }
  gallery([-53, -56], [-52, 60], 27);
  gallery([47, 61], [51, -39], 24);
  for (let i = 0; i < 25; i++) {
    const top = 2.1 + ((i + 1) * 9.3) / 25;
    add(
      "Monumental stair " + (i + 1),
      "box",
      [70, top - 2.1, 1.18],
      [-6, (top + 2.1) / 2, -84 + i * 1.12],
      "#c6ac91",
    );
  }
  function sail(
    name: string,
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
  ) {
    const p = add(
      name,
      "sailVault",
      [w, h, d],
      [x, 11.4 + h / 2, z],
      "#f3efe1",
    );
    p.rotation[1] = yaw;
  }
  sail("Concert Hall · south counter-shell", -23, -24, 39, 23, 38, 180);
  sail("Concert Hall · southern sail", -23, -15, 42, 31, 45);
  sail("Concert Hall · middle sail", -23, 7, 46, 44, 55);
  sail("Concert Hall · crown", -23, 28, 48, 54, 62);
  sail("Concert Hall · harbour counter-shell", -23, 53, 43, 28, 43, 180);
  sail(
    "Joan Sutherland Theatre · south counter-shell",
    19,
    -35,
    34,
    16,
    32,
    180,
  );
  sail("Joan Sutherland Theatre · southern sail", 19, -27, 36, 25, 39);
  sail("Joan Sutherland Theatre · middle sail", 19, -9, 39, 34, 46);
  sail("Joan Sutherland Theatre · crown", 19, 10, 41, 42, 53);
  sail(
    "Joan Sutherland Theatre · harbour counter-shell",
    19,
    32,
    36,
    23,
    38,
    180,
  );
  sail("Bennelong · east shell", 36, -52, 20, 15, 25, 25);
  sail("Bennelong · counter-shell", 34, -61, 17, 10, 18, 205);
  return parts;
}
