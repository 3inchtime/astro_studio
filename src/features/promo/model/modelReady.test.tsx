import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import ModelStudio from "./ModelStudio";
import { createSubject } from "./types";
const state = vi.hoisted(() => ({ notify: (_ready: boolean) => {} }));
vi.mock("./SceneView", () => ({
  SceneView: ({ readyChange }: { readyChange: (ready: boolean) => void }) => {
    state.notify = readyChange;
    return null;
  },
}));
it("waits for the new shooting view after approval and ignores the previous review's delayed ready callback", async () => {
  await i18n.changeLanguage("en");
  function Studio() {
    const [subject, setSubject] = useState(() => {
      const saved = createSubject();
      const part = saved.draft.parts[0];
      part.name = "Existing sculpture";
      saved.draft.sculpture = {
        partId: part.id,
        frame: {target: [0, 0, 0], height: 1},
        views: [0, 120, 240].map(azimuth => ({
          file: azimuth + ".png", azimuth, elevation: 0,
          image: {assetId: String(azimuth), path: azimuth + ".png"},
        })),
      };
      return saved;
    });
    return (
      <ModelStudio
        documentId="doc"
        width={256}
        height={256}
        subject={subject}
        onChange={setSubject}
        onCapture={() => {}}
      />
    );
  }
  render(<Studio />);
  expect(screen.queryByRole("button", { name: "Advanced editing" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Sculpture" })).not.toBeInTheDocument();
  const oldReady = state.notify;
  act(() => oldReady(true));
  fireEvent.click(screen.getByRole("button", { name: "Confirm model" }));
  fireEvent.click(screen.getByRole("button", { name: "Open camera" }));
  const save = screen.getByRole("button", { name: "Save camera" });
  expect(save).toBeDisabled();
  act(() => oldReady(true));
  expect(save).toBeDisabled();
  act(() => state.notify(true));
  expect(save).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Review", exact: true }));
  expect(screen.getByRole("button", { name: "Open camera" })).toBeEnabled();
});

it("opens a saved program in the composer, confirms its source and enables the camera", async () => {
  await i18n.changeLanguage("en");
  const initial = createSubject();
  const source = "const root = new THREE.Group(); return root;";
  initial.draft = { ...initial.draft, parts: [], program: source };
  let saved = initial;
  function Studio() {
    const [subject, setSubject] = useState(initial);
    return <ModelStudio documentId="program" width={256} height={256} subject={subject}
      onCapture={() => {}} onChange={next => { saved = next; setSubject(next); }} />;
  }
  render(<Studio />);
  expect(screen.getByLabelText("Three.js source", { selector: "textarea" })).toHaveValue(source);
  act(() => state.notify(true));
  fireEvent.click(screen.getByRole("button", { name: "Confirm model" }));
  expect(saved.revisions[0].draft.program).toBe(source);
  expect(screen.getByRole("button", { name: "Open camera" })).toBeEnabled();
});
