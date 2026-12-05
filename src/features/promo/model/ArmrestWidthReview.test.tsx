import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ArmrestWidthReview, type ArmrestFrame } from "./ArmrestWidthReview";
import { createReference, createSubject, type ModelDraft } from "./types";
import { templateParts } from "./templates";
import { modelStrings } from "./strings";
import { measureArmrestWidth } from "./armrestWidth";

const mocks = vi.hoisted(() => ({ ai: vi.fn() }));
vi.mock("./armrestProposal", () => ({ proposeArmrestWidth: mocks.ai }));
vi.mock("./ReferenceImage", () => ({
  referenceCanvas: async () => {
    const width = 720,
      height = 100,
      data = new Uint8ClampedArray(width * height * 4);
    for (let y = 25; y < 55; y++)
      for (let x = 65; x < 655; x++) data[(y * width + x) * 4 + 3] = 255;
    return {
      width,
      height,
      getContext: () => ({ getImageData: () => ({ width, height, data }) }),
    };
  },
}));
function mount() {
  const t = modelStrings("en"),
    draft: ModelDraft = {
      ...createSubject().draft,
      unit: "mm",
      parts: templateParts("tubeChair", t),
    };
  const selected = draft.parts.find((p) => p.kind === "tube")!;
  const view = createReference(
    "front",
    { assetId: "a", path: "drawing" },
    720,
    100,
  );
  view.ruler = { a: [0, 0], b: [100, 0], length: 100 };
  const apply = vi.fn(),
    capture = vi.fn(() => "data:image/png;base64,render"),
    onFrame = vi.fn<(f: ArmrestFrame) => void>();
  render(
    <ArmrestWidthReview
      documentId="doc"
      scope={{}}
      view={view}
      draft={draft}
      selected={selected}
      ready
      words={t}
      capture={capture}
      onFrame={onFrame}
      apply={apply}
    />,
  );
  return { apply, onFrame, draft, selected, view, capture };
}
describe("armrest width review", () => {
  it("uses the selected reference, previews real geometry, and records only explicit acceptance", async () => {
    const { draft, view, selected, apply, onFrame } = mount();
    const manual = await screen.findByRole("button", {
      name: "Preview width correction",
    });
    await waitFor(() => expect(manual).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Manufacturer width (mm)"), {
      target: { value: "610" },
    });
    fireEvent.click(manual);
    const frame = onFrame.mock.lastCall![0];
    expect(measureArmrestWidth(frame.draft!, [selected.id])).toBeCloseTo(
      590,
      1,
    );
    expect(frame.draft?.armrestReview).toBeUndefined();
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Discard preview" }));
    expect(onFrame.mock.lastCall![0].draft).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Width target"), {
      target: { value: "manufacturer" },
    });
    fireEvent.click(manual);
    expect(
      within(screen.getByRole("row", { name: /Correction preview/ })).getByText(
        "610 mm",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply correction" }));
    const result: ModelDraft = apply.mock.lastCall![0];
    expect(result.armrestReview).toMatchObject({
      viewId: view.id,
      partIds: [selected.id],
      sourceWidthMm: 590,
      targetSource: "manufacturer",
      targetWidthMm: 610,
      method: "measured",
    });
    expect(result.parts.find((p) => p.id === selected.id)!.tube!.diameter).toBe(
      selected.tube!.diameter,
    );
    expect(draft.armrestReview).toBeUndefined();
  });
  it("ignores stale band reviews and rejects a suggestion which increases width error", async () => {
    const { view, draft, selected, apply, capture } = mount();
    const ai = screen.getByRole("button", { name: "Ask AI about width" });
    await waitFor(() => expect(ai).toBeEnabled());
    let finish!: (v: unknown) => void;
    mocks.ai.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    fireEvent.click(ai);
    expect(mocks.ai).toHaveBeenCalledWith(
      "doc",
      draft,
      view,
      "data:image/png;base64,render",
      expect.objectContaining({
        band: [39, 45],
        sourceWidthMm: 590,
        partIds: [selected.id],
      }),
    );
    expect(capture).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Band top (px)"), {
      target: { value: "38" },
    });
    await act(async () => finish({ widthMm: 590, reason: "Stale" }));
    expect(screen.queryByText("Stale")).toBeNull();
    mocks.ai.mockResolvedValueOnce({ widthMm: 1000, reason: "Worse" });
    fireEvent.click(ai);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      modelStrings("en").armrestFitRejected,
    );
    expect(
      screen.queryByRole("button", { name: "Apply correction" }),
    ).toBeNull();
    expect(apply).not.toHaveBeenCalled();
  });
});
