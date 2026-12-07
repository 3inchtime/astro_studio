import { proposePromo } from "../commands";
import { validateTube, type ModelPart, type ModelDraft } from "./types";
import { applySurfaceFinish, finishes } from "./surfaceFinish";
import {changeCourtyard,type CampusChange} from "./courtyard";
export type PartChange =
  | CampusChange
  | {field:"finishPreset"; value:keyof typeof finishes}
  | { field: "repeat"; value: number }
  | { field: "diameter"; value: number }
  | {
      field: "position" | "dimensions" | "rotation" | "step";
      axis: 0 | 1 | 2;
      value: number;
    };
export function applyPartChange(
  part: ModelPart,
  change: PartChange,
): ModelPart {
  if (change && (change.field==="floorHeight" || change.field==="outerRadius" || change.field==="floorCount" || change.field==="rectangularPlan")) return changeCourtyard(part,change as CampusChange);
  if (change?.field === "finishPreset") {
    if (!Object.prototype.hasOwnProperty.call(finishes, change.value)) throw new Error("invalidPart");
    return applySurfaceFinish(part,change.value);
  }
  if (!change || !Number.isFinite(change.value) || Math.abs(change.value) > 1e7)
    throw new Error("invalidSize");
  const result = structuredClone(part);
  if (change.field === "repeat") {
    if (
      !Number.isInteger(change.value) ||
      change.value < 1 ||
      change.value > 160
    )
      throw new Error("complexity");
    result.repeat = change.value;
  } else if (change.field === "diameter") {
    if (result.kind !== "tube" || !result.tube) throw new Error("invalidPart");
    result.tube.diameter = change.value;
  } else {
    if (
      !["position", "dimensions", "rotation", "step"].includes(change.field) ||
      ![0, 1, 2].includes(change.axis)
    )
      throw new Error("invalidPart");
    if (change.field === "dimensions" && change.value <= 0)
      throw new Error("invalidSize");
    result[change.field][change.axis] = change.value;
    if (change.field === "dimensions")
      result.axisEvidence = {
        ...result.axisEvidence,
        ["xyz"[change.axis]]: { kind: "user" },
      };
  }
  if (result.kind === "tube") validateTube(result.tube, result.dimensions);
  result.parameterEvidence[change.field] = { kind: "user" };
  return result;
}
export function simplePartChange(
  text: string,
  p: ModelPart,
  unit: ModelDraft["unit"],
): PartChange | undefined {
  const finish = text.trim().match(/^(?:(?:将|把)?(?:外立面|立面|表面|材质|材質))?(?:换成|改成|改为|改為|換成|使用)?(铜板|銅板|石灰石|透明玻璃|copper|limestone|clear glass)[。.!]?$/i)?.[1].toLowerCase();
  if (finish) return {field:"finishPreset", value:/铜|銅|copper/.test(finish) ? "copper" : /石灰石|limestone/.test(finish) ? "limestone" : "clearGlass"};
  if(p.kind==="courtyard" && /层高|層高|半径|半徑|radius|storey|story|层数|層數|长方形|矩形|rectang/i.test(text)) return;
  const numbers = [...text.matchAll(/-?(?:\d+\.?\d*|\.\d+)/g)];
  if (numbers.length !== 1) return;
  let value = Number(numbers[0][0]);
  const token = text
    .slice((numbers[0].index ?? 0) + numbers[0][0].length)
    .trim();
  const distanceUnit = token
    .match(/^(毫米|厘米|公分|米|mm\b|cm\b|m\b)/i)?.[1]
    ?.toLowerCase();
  if (distanceUnit) {
    if (unit !== "mm") throw new Error("scaleFirst");
    if (["cm", "厘米", "公分"].includes(distanceUnit)) value *= 10;
    if (distanceUnit === "m" || distanceUnit === "米") value *= 1000;
  }
  if (/重复|重複|copies|instances|个开间|個開間/i.test(text))
    return { field: "repeat", value };
  const movement = [
    [/left|向左|左移/, -1, 0],
    [/right|向右|右移/, 1, 0],
    [/up\b|上移|向上/, 1, 1],
    [/down\b|下移|向下/, -1, 1],
    [/向前|前移|forward/, 1, 2],
    [/向后|向後|后移|後移|backward/, -1, 2],
  ] as const;
  for (const [pattern, sign, axis] of movement)
    if (pattern.test(text.toLowerCase()))
      return {
        field: "position",
        axis,
        value: p.position[axis] + value * sign,
      };
  const clause =
    text.split(/[,，;；。]/).find((fragment) => /\d/.test(fragment)) ?? text;
  const axis = /width|wide|span|宽|寬|跨度/i.test(clause)
    ? 0
    : /height|tall|高/i.test(clause)
      ? 1
      : /depth|deep|深|厚/i.test(clause)
        ? 2
        : undefined;
  const diameter =
    p.kind === "tube" && /diameter|管径|管徑|直径|直徑/i.test(clause);
  if ((axis === undefined && !diameter) || (axis !== undefined && diameter))
    return;
  const previous = diameter ? p.tube!.diameter : p.dimensions[axis!];
  const decrease = /reduce|decrease|shorter|narrower|减少|減少|缩小|縮小/i.test(
    clause,
  );
  const absolute = /(?:\bto\s*|到|至|改为|改為)\s*-?(?:\d|\.)/i.test(clause);
  const change =
    !absolute &&
    (decrease ||
      /increase|wider|taller|larger|deeper|增加|加大|加宽|加寬|加深|加高/i.test(
        clause,
      ));
  if (token.startsWith("%"))
    value =
      previous *
      (change ? 1 + ((decrease ? -1 : 1) * value) / 100 : value / 100);
  else if (change) value = previous + (decrease ? -1 : 1) * value;
  return diameter
    ? { field: "diameter", value }
    : { field: "dimensions", axis: axis!, value };
}
export async function interpretPartChange(
  text: string,
  part: ModelPart,
  draft: ModelDraft,
): Promise<PartChange> {
  const local = simplePartChange(text, part, draft.unit);
  if (local) return local;
  return proposePromo<PartChange>("model", text, {
    courtyardTools: part.courtyard ? "floorHeight: absolute floor-to-floor height; outerRadius: absolute outer slab radius, keep wing depth; floorCount: absolute number of storeys preserving floor height (add one = previous + 1); rectangularPlan: value=outer X length, depth=outer Z span. All distances in draft units." : undefined,
    task: "Return one finishPreset (clearGlass, copper or limestone) for a requested material replacement, or one absolute numeric parameter change for the selected part only. Dimensions are XYZ; tube dimensions are centerline spans and diameter is independently editable in draft units. Rotation is degrees. The repeated bay spacing may be read from context.",
    responseSchema: {
      field:
        part.kind === "courtyard" ? "floorHeight|floorCount|outerRadius|rectangularPlan|finishPreset|dimensions|position|rotation" : part.kind === "tube"
          ? "finishPreset|position|dimensions|rotation|step|repeat|diameter"
          : "finishPreset|position|dimensions|rotation|step|repeat",
      depth: "only for rectangularPlan, outer Z span",
      axis: "0, 1 or 2; omit for repeat and diameter",
      value: "number, or preset key for finishPreset",
    },
    unit: draft.unit,
    selected: part,
    parts: draft.parts.map((p) => ({
      name: p.name,
      step: p.step,
      repeat: p.repeat,
    })),
  });
}
