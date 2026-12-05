import { proposePromo } from "../commands";
import type { ModelPart, ModelDraft } from "./types";
export type PartChange =
  | { field: "repeat"; value: number }
  | {
      field: "position" | "dimensions" | "rotation" | "step";
      axis: 0 | 1 | 2;
      value: number;
    };
export function applyPartChange(
  part: ModelPart,
  change: PartChange,
): ModelPart {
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
  result.parameterEvidence[change.field] = { kind: "user" };
  return result;
}
export function simplePartChange(
  text: string,
  p: ModelPart,
  unit: ModelDraft["unit"],
): PartChange | undefined {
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
  const axis = /width|wide|宽|寬/i.test(text)
    ? 0
    : /height|tall|高/i.test(text)
      ? 1
      : /depth|deep|深|厚/i.test(text)
        ? 2
        : undefined;
  if (axis === undefined) return;
  const decrease = /reduce|decrease|shorter|narrower|减少|減少|缩小|縮小/i.test(
    text,
  );
  const change =
    decrease ||
    /increase|wider|taller|larger|deeper|增加|加大|加宽|加寬|加深|加高/i.test(
      text,
    );
  if (token.startsWith("%"))
    value =
      p.dimensions[axis] *
      (change ? 1 + ((decrease ? -1 : 1) * value) / 100 : value / 100);
  else if (change) value = p.dimensions[axis] + (decrease ? -1 : 1) * value;
  return { field: "dimensions", axis, value };
}
export async function interpretPartChange(
  text: string,
  part: ModelPart,
  draft: ModelDraft,
): Promise<PartChange> {
  const local = simplePartChange(text, part, draft.unit);
  if (local) return local;
  return proposePromo<PartChange>("model", text, {
    task: "Return one absolute numeric parameter change for the selected part only. Dimensions are XYZ, rotation is degrees. The repeated bay spacing may be read from context.",
    responseSchema: {
      field: "position|dimensions|rotation|step|repeat",
      axis: "0, 1 or 2; omit for repeat",
      value: "number",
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
