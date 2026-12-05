import { proposePromo, savePromoImage } from "../commands";
import { referenceCanvas } from "./ReferenceImage";
import { validateParts, type ModelPart, type PromoSubject } from "./types";
import { hasTauriRuntime } from "../../../lib/desktop";
export async function proposeParts(
  subject: PromoSubject,
  documentId: string,
  instruction: string,
) {
  if (!subject.references.length) throw new Error("addReference");
  if (!hasTauriRuntime()) throw new Error("requiresDesktop");
  const imagePaths = await Promise.all(
    subject.references.map(async (v) => {
      const result = await savePromoImage(
        documentId,
        (await referenceCanvas(v)).toDataURL("image/png"),
      );
      return result.path;
    }),
  );
  const response = await proposePromo<{ parts: ModelPart[] }>(
    "model",
    instruction,
    {
      coordinateSystem:
        "Y up, front +Z, dimensions XYZ. Respect labeled views and calibration. Relative if unknown. Return a complete part list. Include provenance for inferred, observed and user dimensions. For normalized lathe profile x is radius, y is height.",
      responseSchema: {
        parts: [
          {
            id: "stable name",
            name: "part label",
            kind: "box|cylinder|extrude|lathe",
            parentId: "optional parent id",
            dimensions: [1, 1, 1],
            position: [0, 0.5, 0],
            rotation: [0, 0, 0],
            repeat: 1,
            step: [0, 0, 0],
            profile: [
              [0, 0],
              [1, 0],
              [0, 1],
            ],
            color: "#d5cbb7",
            evidence: {
              kind: "observed",
              viewId: "matching view ID",
              point: [0, 0],
            },
            parameterEvidence: { dimensions: { kind: "inferred" } },
          },
        ],
      },
      views: subject.references.map(({ image: _, ...view }) => view),
      existingParts: subject.draft.parts,
      features: subject.features,
    },
    imagePaths,
  );
  validateParts(response.parts, subject.references);
  if (!response.parts.length) throw new Error("invalidPart");
  return response.parts;
}
