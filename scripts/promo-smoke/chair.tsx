// Deterministic replacements for native IPC only. The reviewer, image preparation,
// renderer, confirmation, and exporter are the same modules used by the desktop UI.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import ModelStudio from "../../src/features/promo/model/ModelStudio";
import type { PromoSubject } from "../../src/features/promo/model/types";
import "../../src/styles/globals.css";
import "../../src/features/promo/PromoWorkspace.css";

const separateArms = new URLSearchParams(location.search).get("armrests") === "pair";
const views = ["front", "right", "top"];
const images = new Map<string, string>();
const original: Record<string, string> = {};
for (const direction of views) {
  // Original orthographic drawings author the intended 480 mm armrest span
  // independently of the initial provider proposal (400 mm). 1.5 mm/px.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 640;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 640, 640);
  ctx.strokeStyle = "#333";
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.translate(320, direction === "top" ? 320 : 640);
  ctx.scale(1 / 1.5, 1 / 1.5);
  function panel(x: number, y: number, width: number, height: number) {
    ctx.lineWidth = 3;
    ctx.fillStyle = "#e7ddc6";
    ctx.fillRect(x, y, width, height);
    ctx.strokeRect(x, y, width, height);
  }
  function pipe(points: number[][]) {
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    ctx.stroke();
  }
  if (direction === "front") {
    for (const x of [-180, 180])
      pipe([
        [x, -675],
        [x, -12],
      ]);
    panel(-195, -455, 390, 40);
    if (separateArms) {
      for (const x of [-240, 240])
        pipe([
          [x, -545],
          [x, -615],
        ]);
    } else {
      pipe([
        [-240, -615],
        [240, -615],
      ]);
    }
    panel(-195, -805, 390, 245);
  } else if (direction === "right") {
    for (const z of [-155, 155])
      pipe([
        [z, z < 0 ? -420 : -675],
        [z, -12],
      ]);
    panel(-185, -455, 370, 40);
    panel(157, -805, 28, 245);
    pipe(
      separateArms
        ? [
            [-190, -615],
            [171, -615],
            [190, -545],
          ]
        : [
            [-190, -615],
            [190, -615],
          ],
    );
  } else {
    panel(-195, -185, 390, 370);
    panel(-195, -185, 390, 28);
    if (separateArms) {
      for (const x of [-240, 240])
        pipe([
          [x, -190],
          [x, 190],
        ]);
    } else
      pipe([
        [-240, 190],
        [-240, -160],
        [-210, -190],
        [210, -190],
        [240, -160],
        [240, 190],
      ]);
  }
  const path = "drawing/" + direction + ".png";
  original[direction] = canvas.toDataURL("image/png");
  images.set(path, original[direction]);
}

function chairParts(frontId: string) {
  function part(id: string, name: string, dimensions: number[], position: number[]) {
    return {
      id,
      name,
      kind: "box",
      dimensions,
      position,
      rotation: [0, 0, 0],
      repeat: 1,
      step: [0, 0, 0],
      profile: [],
      color: "#b79767",
      evidence: { kind: "observed", viewId: frontId },
      parameterEvidence: {},
    };
  }
  return [
    part("seat", "Seat", [390, 40, 370], [0, 435, 0]),
    part("back", "Backrest", [390, 245, 28], [0, 682.5, -171]),
    ...[-155, 155].map((z, i) => ({
      ...part(
        "legs-" + i,
        "Leg pair " + (i + 1),
        [24, z < 0 ? 675 : 415, 24],
        [-180, z < 0 ? 337.5 : 207.5, z],
      ),
      kind: "cylinder",
      repeat: 2,
      step: [360, 0, 0],
      color: "#536571",
    })),
    ...(separateArms
      ? [-200, 200].map((x) => ({
          ...part(
            x < 0 ? "left-arm" : "right-arm",
            x < 0 ? "Left armrest" : "Right armrest",
            [1, 70, 380],
            [x, 580, 0],
          ),
          kind: "tube",
          color: "#426371",
          tube: {
            diameter: 24,
            path: [
              [0, -0.5, -0.5],
              [0, 0.5, -0.45],
              [0, 0.5, 0.5],
            ],
          },
        }))
      : [
          {
            ...part("armrest", "Bent armrest", [400, 1, 380], [0, 615, 0]),
            kind: "tube",
            color: "#426371",
            tube: {
              diameter: 24,
              path: [
                [-0.5, 0, 0.5],
                [-0.5, 0, -0.42],
                [-0.44, 0, -0.5],
                [0.44, 0, -0.5],
                [0.5, 0, -0.42],
                [0.5, 0, 0.5],
              ],
            },
          },
        ]),
  ];
}

interface Request {
  kind: string;
  context: {
    task?: string;
    selected?: { id: string };
    view?: { id: string };
    viewId?: string;
    partIds?: string[];
    views?: { id: string; direction: string }[];
  };
  imagePaths: string[];
}
const evidence = {
  subject: undefined as PromoSubject | undefined,
  requests: [] as { request: Request; images: string[] }[],
  exports: [] as string[],
  original,
};
Object.assign(window, {
  chairEvidence: evidence,
  __TAURI_INTERNALS__: {
    convertFileSrc: (path: string) => images.get(path) ?? path,
    async invoke(command: string, payload: any) {
      switch (command) {
        case "pick_source_images":
          return views.map((view) => "drawing/" + view + ".png");
        case "import_canvas_asset":
          return { id: crypto.randomUUID(), file_path: payload.path };
        case "save_promo_image": {
          const path = "prepared/" + crypto.randomUUID() + ".png";
          images.set(path, payload.pngBase64);
          return { id: crypto.randomUUID(), file_path: path };
        }
        case "propose_promo": {
          const request: Request = payload;
          evidence.requests.push({
            request,
            images: request.imagePaths.map((path) => {
              const image = images.get(path);
              if (!image) throw new Error("Unknown prepared image " + path);
              return image;
            }),
          });
          if (request.context.task === "review_armrest_width") {
            const first =
              evidence.requests.filter((r) => r.request.context.task === "review_armrest_width").length === 1;
            // First response deliberately reports a narrower reference. The UI
            // must reject this poorer fit before offering a candidate to apply.
            return {
              viewId: request.context.viewId,
              partIds: request.context.partIds,
              sourceEdges: first ? [210, 430] : [152, 488],
              modelEdges: [320 - 212 / 1.5, 320 + 212 / 1.5],
              reason: first
                ? "Deliberately conflicting edge readings."
                : "Both outer rails are visible in this band.",
            };
          }
          if (request.context.task === "review_selected_part") {
            return {
              partId: request.context.selected!.id,
              viewId: request.context.view!.id,
              reason: "The front drawing shows a 480 mm centreline span.",
              change: { field: "dimensions", axis: 0, value: 480 },
            };
          }
          return { parts: chairParts(request.context.views!.find((view) => view.direction === "front")!.id) };
        }
        case "export_reviewed_model": {
          const blob = new Blob([payload], { type: "model/gltf-binary" });
          const reader = new FileReader();
          await new Promise<void>((resolve, reject) => {
            reader.onload = () => resolve();
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          evidence.exports.push(String(reader.result).split(",")[1]);
          return true;
        }
        default:
          throw new Error("Unexpected desktop command " + command);
      }
    },
  },
});

function Fixture() {
  const [subject, setSubject] = useState<PromoSubject>();
  return (
    <ModelStudio
      documentId="chair-smoke"
      subject={subject}
      width={800}
      height={600}
      onChange={(next) => {
        evidence.subject = next;
        setSubject(next);
      }}
      onCapture={() => {}}
    />
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
