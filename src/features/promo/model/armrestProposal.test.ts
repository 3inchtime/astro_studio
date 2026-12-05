import { describe, expect, it, vi } from "vitest";
import { createPart, createReference, createSubject } from "./types";
import { proposePromo } from "../commands";
import { proposeArmrestWidth } from "./armrestProposal";

vi.mock("../../../lib/desktop", () => ({ hasTauriRuntime: () => true }));
vi.mock("./ReferenceImage", () => ({
  referenceCanvas: async () => ({
    width: 1024,
    height: 768,
    toDataURL: () => "original",
  }),
}));
vi.mock("../commands", () => ({
  proposePromo: vi.fn(),
  savePromoImage: vi.fn(async (_documentId, data: string) => ({ path: data })),
}));

const view = createReference(
  "front",
  { assetId: "drawing", path: "drawing" },
  2048,
  1536,
);
view.ruler = { a: [0, 0], b: [100, 0], length: 100 };
const draft = createSubject().draft;
draft.unit = "mm";
draft.parts = [createPart("tube", "left"), createPart("tube", "right")];
const partIds = draft.parts.map((p) => p.id);
const context = {
  partIds,
  band: [100, 200] as [number, number],
  sourceWidthMm: 560,
  modelWidthMm: 470,
};
const reply = {
  viewId: view.id,
  partIds,
  sourceEdges: [100, 380],
  modelEdges: [123, 358],
  reason: "Both rails are too close.",
};
describe("armrest image measurements", () => {
  it("derives the new width from the two actual images at their transmitted resolution", async () => {
    vi.mocked(proposePromo).mockResolvedValueOnce(reply);
    expect(
      await proposeArmrestWidth("doc", draft, view, "render", context),
    ).toEqual({ widthMm: 560, reason: reply.reason });
    expect(proposePromo).toHaveBeenLastCalledWith(
      "model",
      expect.any(String),
      expect.objectContaining({
        task: "review_armrest_width",
        imageSize: [1024, 768],
        band: [50, 100],
        mmPerPixel: 2,
      }),
      ["original", "render"],
    );
  });
  it("asks for another measurement band when either outline is indistinct", async () => {
    vi.mocked(proposePromo).mockResolvedValueOnce({ ...reply, modelEdges: null });
    await expect(proposeArmrestWidth("doc", draft, view, "render", context))
      .rejects.toThrow("armrestEdgesMissing");
  });
  it("rejects a stale target and out-of-bounds edges", async () => {
    for (const invalid of [
      { ...reply, partIds: ["foreign"] },
      { ...reply, sourceEdges: [10, 1028] },
    ]) {
      vi.mocked(proposePromo).mockResolvedValueOnce(invalid);
      await expect(
        proposeArmrestWidth("doc", draft, view, "render", context),
      ).rejects.toThrow();
    }
  });
});
