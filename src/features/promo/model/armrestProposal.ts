import i18n from "../../../i18n";
import { hasTauriRuntime } from "../../../lib/desktop";
import { proposePromo, savePromoImage } from "../commands";
import { calibrate, orientedSize } from "./calibration";
import { referenceCanvas } from "./ReferenceImage";
import type { ModelDraft, ReferenceView, Vec2 } from "./types";

interface WidthContext {
  partIds: string[];
  band: Vec2;
  sourceWidthMm: number;
  modelWidthMm: number;
  officialWidthMm?: number;
  targetSource?: "drawing" | "manufacturer";
}

function edgeSpan(value: unknown, width: number) {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !value.every((x) => typeof x === "number" && Number.isFinite(x)) ||
    value[0] < 0 ||
    value[1] > width ||
    value[1] <= value[0]
  )
    throw new Error("invalidPart");
  return value[1] - value[0];
}

export async function proposeArmrestWidth(
  documentId: string,
  draft: ModelDraft,
  view: ReferenceView,
  renderPng: string,
  context: WidthContext,
): Promise<{ widthMm: number; reason: string }> {
  if (!hasTauriRuntime()) throw new Error("requiresDesktop");
  const scale = calibrate(view),
    ids = context.partIds;
  const [w, h] = orientedSize(view);
  if (
    view.direction !== "front" ||
    !scale ||
    draft.unit !== "mm" ||
    ids.length < 1 ||
    ids.length > 2 ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) =>
      draft.parts.some((p) => p.id === id && p.kind === "tube"),
    ) ||
    !context.band.every(Number.isFinite) ||
    context.band[0] < 0 ||
    context.band[1] > h ||
    context.band[0] >= context.band[1] ||
    !Number.isFinite(context.modelWidthMm) ||
    context.modelWidthMm <= 0
  )
    throw new Error("invalidPart");

  const source = await referenceCanvas(view, 1024);
  const mmPerPixel = (scale * w) / source.width;
  const images = await Promise.all(
    [source.toDataURL("image/png"), renderPng].map((p) =>
      savePromoImage(documentId, p),
    ),
  );
  const reply = await proposePromo<{
    viewId: string;
    partIds: string[];
    sourceEdges: unknown;
    modelEdges: unknown;
    reason: string;
  }>(
    "model",
    "Compare the calibrated front drawing (image 1) and registered render (image 2). Inside the supplied horizontal band read the outer left and right edges of BOTH armrests in each image, in pixels starting at the left of the transmitted image. Ignore seat, back and legs. Report the four observed edge coordinates, or null edges if the band or visibility is unsuitable. Preserve tube gauge. The editor calculates symmetric X movement and verifies rebuilt geometry before approval.",
    {
      task: "review_armrest_width",
      language: i18n.resolvedLanguage || i18n.language,
      viewId: view.id,
      partIds: ids,
      imageSize: [source.width, source.height],
      mmPerPixel,
      band: context.band.map((y) => (y * source.height) / h),
      selected: draft.parts
        .filter((p) => ids.includes(p.id))
        .map((p) => ({ id: p.id, name: p.name })),
      responseSchema: {
        viewId: view.id,
        partIds: ids,
        sourceEdges: "[leftX,rightX] or null",
        modelEdges: "[leftX,rightX] or null",
        reason: "brief visual evidence in the requested language",
      },
    },
    images.map((i) => i.path),
  );
  if (
    !reply ||
    reply.viewId !== view.id ||
    !Array.isArray(reply.partIds) ||
    reply.partIds.length !== ids.length ||
    !ids.every((id) => reply.partIds.includes(id)) ||
    typeof reply.reason !== "string" ||
    !reply.reason.trim() ||
    reply.reason.length > 1600
  )
    throw new Error("invalidPart");
  if (reply.sourceEdges === null || reply.modelEdges === null)
    throw new Error("armrestEdgesMissing");
  const sourceSpan = edgeSpan(reply.sourceEdges, source.width),
    modelSpan = edgeSpan(reply.modelEdges, source.width);
  const target =
    context.targetSource === "manufacturer"
      ? context.officialWidthMm
      : undefined;
  if (
    context.targetSource === "manufacturer" &&
    (typeof target !== "number" || !Number.isFinite(target) || target <= 0)
  )
    throw new Error("invalidSize");
  const widthMm =
    context.modelWidthMm +
    (target ?? sourceSpan * mmPerPixel) -
    modelSpan * mmPerPixel;
  if (!Number.isFinite(widthMm) || widthMm <= 0) throw new Error("invalidSize");
  return { widthMm, reason: reply.reason.trim() };
}
