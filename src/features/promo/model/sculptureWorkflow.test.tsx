import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import ModelStudio from "./ModelStudio";
import {
  createPart,
  createSubject,
  validStoredModel,
  type PromoSubject,
} from "./types";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  register: vi.fn(),
  run: vi.fn(),
  load: vi.fn(),
  export: vi.fn(),
}));
vi.mock("./sculptureFiles", () => ({
  readSculptureFiles: mocks.read,
  registerSculptureFiles: mocks.register,
  loadSculptureViews: mocks.load,
}));
vi.mock("./sculptureHarness", () => ({ runSculptureHarness: mocks.run }));
vi.mock("./exportModel", () => ({ exportReviewedModel: mocks.export }));
vi.mock("./SceneView", () => ({
  SceneView: ({
    draft,
    readyChange,
  }: {
    draft: PromoSubject["draft"];
    readyChange: (r: boolean) => void;
  }) => {
    useEffect(() => readyChange(true), [readyChange]);
    return (
      <div data-testid="scene">{draft.parts.map((p) => p.name).join("/")}</div>
    );
  },
}));

it("previews registered views, rolls back, applies, confirms and exports the retained sculpture", async () => {
  await i18n.changeLanguage("en");
  const subject = createSubject(),
    retained = createPart("box", "Locked base");
  retained.parameterEvidence.color = { kind: "user" };
  subject.draft.parts = [retained];
  const frame = { target: [0, 0.5, 0], height: 1.5 };
  const sources = ["one.png", "two.png", "three.png"].map((file, i) => ({
    file,
    azimuth: i * 120,
    elevation: 10,
    png: "data:image/png;base64,xxx",
  }));
  const views = sources.map(({ azimuth, elevation }) => ({
    azimuth,
    elevation,
  }));
  mocks.read.mockResolvedValue({ frame, views, sources });
  const result = createPart("box", "Mesh");
  const step = {
    resolution: 32,
    fit: 0.98,
    accepted: false,
    reviewer: "vision",
    reason: "Preserved fine detail",
  };
  mocks.run.mockResolvedValue({ part: result, steps: [step] });
  mocks.register.mockResolvedValue({
    frame,
    partId: result.id,
    views: sources.map(({ png, ...v }) => ({
      ...v,
      image: { assetId: v.file, path: png },
    })),
  });
  mocks.export.mockResolvedValue(true);
  const changes = vi.fn();
  function Editor() {
    const [current, set] = useState(subject);
    return (
      <ModelStudio
        documentId="one"
        subject={current}
        width={640}
        height={480}
        onChange={(s) => {
          changes(s);
          set(s);
        }}
        onCapture={() => {}}
      />
    );
  }
  render(<Editor />);
  fireEvent.click(screen.getByRole("button", { name: "Sculpture" }));
  fireEvent.change(
    screen.getByLabelText("Import calibrated views", { selector: "input" }),
    { target: { files: [new File(["{}"], "scene.json")] } },
  );
  const run = await screen.findByRole("button", { name: "Preview sculpture" });
  await waitFor(() => expect(run).toBeEnabled());
  fireEvent.click(run);
  const apply = await screen.findByRole("button", { name: "Apply" });
  expect(screen.getByTestId("scene")).toHaveTextContent(
    "Locked base/Sculpture",
  );
  expect(screen.getByText(/Preserved fine detail/)).toBeVisible();
  expect(mocks.run).toHaveBeenCalledWith(
    views,
    frame,
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  expect(changes).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Confirm model" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Discard preview" }));
  expect(screen.getByTestId("scene")).toHaveTextContent(/^Locked base$/);
  expect(mocks.register).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Preview sculpture" }));
  const acceptPreview = await screen.findByRole("button", { name: "Apply" });
  await waitFor(() => expect(acceptPreview).toBeEnabled());
  fireEvent.click(acceptPreview);
  await waitFor(() => expect(changes).toHaveBeenCalledTimes(1));
  const next: PromoSubject = changes.mock.calls[0][0];
  expect(next.draft.parts[0]).toEqual(retained);
  expect(next.draft.grounded).toBe(true);
  expect(validStoredModel(next)).toBe(true);
  expect(next.draft.sculpture?.views.map((v) => v.image.assetId)).toEqual(
    sources.map((v) => v.file),
  );
  const confirm = screen.getByRole("button", { name: "Confirm model" });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  fireEvent.click(await screen.findByRole("button", { name: "Open camera" }));
  fireEvent.click(screen.getByRole("button", { name: /export model/i }));
  await waitFor(() =>
    expect(mocks.export).toHaveBeenCalledWith(
      expect.objectContaining({ draft: next.draft }),
    ),
  );
  expect(apply).not.toBeInTheDocument();
});

it("preserves the calibrated off-floor height when starting a new sculpture", async () => {
  await i18n.changeLanguage("en");
  const subject = createSubject(),
    changes = vi.fn();
  const part = createPart("box", "Floating model");
  part.position = [2, 9, 3];
  const frame = { target: [2, 9, 3], height: 4 };
  const sources = ["a.png", "b.png", "c.png"].map((file, i) => ({
    file,
    azimuth: 120 * i,
    elevation: 0,
    png: "data:image/png;base64,xxx",
  }));
  mocks.read.mockResolvedValue({ frame, sources, views: sources });
  mocks.run.mockResolvedValue({ part, steps: [] });
  mocks.register.mockResolvedValue({
    frame,
    partId: part.id,
    views: sources.map(({ png, ...v }) => ({
      ...v,
      image: { assetId: v.file, path: png },
    })),
  });
  render(
    <ModelStudio
      documentId="new"
      subject={subject}
      width={640}
      height={480}
      onChange={changes}
      onCapture={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Sculpture" }));
  fireEvent.change(
    screen.getByLabelText("Import calibrated views", { selector: "input" }),
    {
      target: { files: [new File(["{}"], "camera.json")] },
    },
  );
  const preview = await screen.findByRole("button", {
    name: "Preview sculpture",
  });
  await waitFor(() => expect(preview).toBeEnabled());
  fireEvent.click(preview);
  const apply = await screen.findByRole("button", { name: "Apply" });
  await waitFor(() => expect(apply).toBeEnabled());
  fireEvent.click(apply);
  await waitFor(() => expect(changes).toHaveBeenCalledOnce());
  const { draft } = changes.mock.calls[0][0];
  expect(draft.parts[0].position).toEqual([2, 9, 3]);
  expect(draft.grounded).toBe(false);
});
