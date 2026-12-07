import type { ModelPart } from "./types";

export const finishes = {
  clearGlass: {
    color: "#bedee6",
    roughness: 0.09,
    metalness: 0.02,
    opacity: 0.32,
  },
  copper: { color: "#b97650", roughness: 0.37, metalness: 0.86, opacity: 1 },
  limestone: { color: "#d4c4aa", roughness: 0.88, metalness: 0, opacity: 1 },
} as const;

export function applySurfaceFinish(
  part: ModelPart,
  finish: keyof typeof finishes,
): ModelPart {
  const evidence = { ...part.parameterEvidence };
  for (const field of ["color", "roughness", "metalness", "opacity"] as const)
    evidence[field] = { kind: "user" };
  return { ...part, ...finishes[finish], parameterEvidence: evidence };
}
