import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import ModelStudio from "./ModelStudio";
import * as inspection from "./inspection";
import {
  createPart,
  createReference,
  createSubject,
  type ModelDraft,
  type PromoSubject,
} from "./types";

const api = vi.hoisted(() => ({ suggest: vi.fn() }));
vi.mock("./reviewProposal", () => ({ proposeReviewCorrection: api.suggest }));
vi.mock("./SceneView", () => ({
  SceneView: forwardRef(function Stage(
    {
      draft,
      readyChange,
    }: {
      draft: ModelDraft;
      readyChange: (v: boolean) => void;
    },
    ref,
  ) {
    useImperativeHandle(ref, () => ({
      captureReview: () => "data:image/png;base64,render",
      captureInspectionView: () => "data:image/png;base64,inspection",
    }));
    useEffect(() => {
      readyChange(true);
    }, [readyChange]);
    return (
      <output aria-label="stage dimensions">
        {JSON.stringify(draft.parts.map((p) => p.dimensions))}
      </output>
    );
  }),
}));
function fixture() {
  const s = createSubject();
  s.draft.parts = [createPart("box", "Seat"), createPart("box", "Leg")];
  s.references = ["front", "right"].map((dir) =>
    createReference(
      dir as "front" | "right",
      { assetId: dir, path: dir },
      100,
      100,
    ),
  );
  return s;
}
function mount(s: PromoSubject, changed = vi.fn()) {
  function Test() {
    const [subject, setSubject] = useState(s);
    return (
      <ModelStudio
        width={100}
        height={100}
        documentId="doc"
        subject={subject}
        onChange={(v) => {
          changed(v);
          setSubject(v);
        }}
        onCapture={() => {}}
      />
    );
  }
  render(<Test />);
  fireEvent.click(screen.getByRole("button", { name: "Advanced editing" }));
  return changed;
}
it("renders, discards and applies one manual numeric edit without a network request", async () => {
  await i18n.changeLanguage("en");
  const subject = fixture(),
    changed = mount(subject);
  const panel = within(
    screen.getByRole("region", { name: "Review selected part" }),
  );
  fireEvent.click(panel.getByLabelText("Manual correction", { selector: "summary" }));
  fireEvent.change(panel.getByLabelText("New value"), {
    target: { value: "2.5" },
  });
  fireEvent.click(panel.getByRole("button", { name: "Preview change" }));
  expect(screen.getByLabelText("stage dimensions")).toHaveTextContent(
    "[[2.5,1,1],[1,1,1]]",
  );
  expect(changed).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Confirm model" })).toBeDisabled();
  fireEvent.click(panel.getByRole("button", { name: "Discard preview" }));
  expect(screen.getByLabelText("stage dimensions")).toHaveTextContent(
    "[[1,1,1],[1,1,1]]",
  );
  fireEvent.click(panel.getByRole("button", { name: "Preview change" }));
  fireEvent.click(panel.getByRole("button", { name: "Apply correction" }));
  expect(changed.mock.lastCall?.[0].draft.parts[0].dimensions).toEqual([
    2.5, 1, 1,
  ]);
  expect(screen.getByRole("button", { name: "Confirm model" })).toBeEnabled();
  expect(api.suggest).not.toHaveBeenCalled();
});
it("drops a delayed AI result when the selected view changes and can request the new view", async () => {
  await i18n.changeLanguage("en");
  const subject = fixture(),
    changed = mount(subject);
  let finish!: (v: unknown) => void;
  api.suggest.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const suggest = () =>
    screen.getByRole("button", { name: "Suggest one correction" });
  fireEvent.click(suggest());
  expect(api.suggest).toHaveBeenCalledWith(
    "doc",
    subject.draft,
    subject.draft.parts[0],
    subject.references[0],
    "data:image/png;base64,render",
  );
  fireEvent.click(screen.getByRole("button", { name: "right", exact: true }));
  await act(async () => {
    finish({
      reason: "Old view",
      change: { field: "dimensions", axis: 0, value: 3 },
    });
  });
  expect(screen.queryByText("Old view")).toBeNull();
  api.suggest.mockResolvedValueOnce({
    reason: "Match the side elevation",
    change: { field: "dimensions", axis: 1, value: 2 },
  });
  fireEvent.click(suggest());
  expect(await screen.findByText("Match the side elevation")).toBeVisible();
  expect(screen.getByLabelText("stage dimensions")).toHaveTextContent(
    "[[1,2,1],[1,1,1]]",
  );
  const parts = within(screen.getByRole("group", { name: "Parts" }));
  fireEvent.click(parts.getByRole("button", { name: "Leg" }));
  expect(screen.queryByText("Match the side elevation")).toBeNull();
  expect(screen.queryByRole("button", { name: "Apply correction" })).toBeNull();
  expect(changed).not.toHaveBeenCalled();
});
it("previews a parsed local text instruction against the selected drawing", async () => {
  await i18n.changeLanguage("en");
  const changed = mount(fixture());
  fireEvent.click(
    screen.getByLabelText("Edit selected part", { selector: "summary" }),
  );
  const entry = screen.getByRole("textbox", { name: "Edit selected part" });
  fireEvent.change(entry, { target: { value: "width 1.75" } });
  fireEvent.click(
    within(entry.closest("details")!).getByRole("button", {
      name: "Preview change",
    }),
  );
  expect(await screen.findByText("Correction preview")).toBeVisible();
  expect(screen.getByLabelText("stage dimensions")).toHaveTextContent(
    "[[1.75,1,1],[1,1,1]]",
  );
  expect(changed).not.toHaveBeenCalled();
});

it("carries a clicked finding into the correction preview and clears it after changing the view", async () => {
  await i18n.changeLanguage("en");
  const subject = fixture();
  subject.draft.unit = "mm";
  subject.references.forEach((v) => {
    v.ruler = { a: [0, 0], b: [10, 0], length: 100 };
  });
  const finding = {
    partId: subject.draft.parts[1].id,
    viewId: subject.references[1].id,
    category: "shape",
    certainty: "observed",
    priority: "high",
    reason: "The leg projects too far forward.",
  } as const;
  const report = vi
    .spyOn(inspection, "inspectModelViews")
    .mockResolvedValueOnce([finding]);
  const changed = mount(subject);
  fireEvent.click(
    screen.getByRole("button", { name: "Inspect reference views" }),
  );
  fireEvent.click(
    await screen.findByRole("button", {
      name: /The leg projects too far forward/,
    }),
  );
  const panel = within(
    screen.getByRole("region", { name: "Review selected part" }),
  );
  expect(panel.getByText(finding.reason)).toBeVisible();
  expect(panel.getByRole("heading")).toHaveFocus();
  api.suggest.mockResolvedValueOnce({
    reason: "Move the leg back.",
    change: { field: "position", axis: 2, value: -1 },
  });
  fireEvent.click(
    panel.getByRole("button", { name: "Suggest one correction" }),
  );
  await panel.findByText("Move the leg back.");
  expect(api.suggest.mock.lastCall?.[5]).toEqual(finding);
  expect(changed).not.toHaveBeenCalled();
  fireEvent.click(panel.getByRole("button", { name: "Discard preview" }));
  fireEvent.click(screen.getByRole("button", { name: "front", exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "right", exact: true }));
  expect(
    within(
      screen.getByRole("region", { name: "Review selected part" }),
    ).queryByText(finding.reason),
  ).toBeNull();
  report.mockRestore();
});
