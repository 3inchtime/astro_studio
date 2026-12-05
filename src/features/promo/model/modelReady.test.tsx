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
    const [subject, setSubject] = useState(createSubject);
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
  expect(
    screen.getByRole("combobox", { name: "Starting geometry" }),
  ).toHaveValue("");
  act(() => state.notify(true));
  expect(screen.getByRole("button", { name: "Confirm model" })).toBeDisabled();
  fireEvent.change(
    screen.getByRole("combobox", { name: "Starting geometry" }),
    { target: { value: "chair" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "Apply Chair template" }));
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
