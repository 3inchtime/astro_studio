import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import MultiViewInspection from "./MultiViewInspection";
import { inspectModelViews } from "./inspection";
import { createSubject, createReference } from "./types";
vi.mock("./inspection", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./inspection")>()),
  inspectModelViews: vi.fn(),
}));
function sample() {
  const subject = createSubject();
  subject.draft.unit = "mm";
  const ref = createReference("front", { assetId: "ref", path: "" }, 100, 80);
  ref.ruler = { a: [0, 0], b: [10, 0], length: 100 };
  subject.references = [ref];
  return subject;
}
it("opens the reported original and part, and discards a delayed result from a different draft", async () => {
  const subject = sample(),
    select = vi.fn();
  const props = {
    documentId: "doc",
    subject,
    language: "en",
    ready: true,
    captureView: () => "pixels",
    onSelect: select,
  };
  const finding = {
    priority: "high",
    category: "shape",
    certainty: "observed",
    viewId: subject.references[0].id,
    partId: subject.draft.parts[0].id,
    reason: "Missing upper arc",
  } as const;
  vi.mocked(inspectModelViews).mockResolvedValueOnce([finding]);
  const { rerender } = render(<MultiViewInspection {...props} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Inspect reference views" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /Missing upper arc/ }),
  );
  expect(select).toHaveBeenCalledWith(finding);
  let finish!: (list: (typeof finding)[]) => void;
  vi.mocked(inspectModelViews).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Inspect reference views" }),
  );
  rerender(<MultiViewInspection {...props} subject={sample()} />);
  await act(async () => finish([finding]));
  expect(screen.queryByText("Missing upper arc")).toBeNull();
});
