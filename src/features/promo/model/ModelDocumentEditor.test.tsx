import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps, Ref } from "react";
import { useEffect, useImperativeHandle } from "react";
import { expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import ModelDocumentEditor from "./ModelDocumentEditor";
import { Box3, Vector3 } from "three";
import { createCameraRecipe } from "./cameraRecipe";
import { createSubject } from "./types";

const renderer = vi.hoisted(() => ({ fitModel: vi.fn(), setView: vi.fn(), matchesCamera: vi.fn() }));
vi.mock("./SceneView", () => ({
  SceneView: ({ ref, readyChange, ...props }: {
    ref: Ref<typeof renderer>;
    readyChange: (ready: boolean) => void;
    onMove: () => void;
    fullViewport: boolean;
    showFrame: boolean;
    showGrid: boolean;
    showAxes: boolean;
    wireframe: boolean;
    navigationMode: string;
    width: number;
    height: number;
  }) => {
    useImperativeHandle(ref, () => renderer);
    useEffect(() => { readyChange(true); }, [readyChange]);
    return <><button onClick={props.onMove}>Finish camera gesture</button><output data-testid="viewport">{JSON.stringify(props)}</output></>;
  },
}));

it("operates the shared viewport and keeps the chosen output size when the frame is hidden", async () => {
  await i18n.changeLanguage("en");
  type Session = ComponentProps<typeof ModelDocumentEditor>["session"];
  const session = { content: { layers: [], frame: { width: 800, height: 600 }, promo: { model: createSubject() } } } as Session;
  render(<ModelDocumentEditor documentId="doc" variant={{ id: "v", slotId: "slot", label: "Tower" }} session={session} />);
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const props = () => JSON.parse(screen.getByTestId("viewport").textContent!);
  expect(props()).toMatchObject({ fullViewport: true, showFrame: true, navigationMode: "orbit" });
  press("Pan");
  expect(screen.getByRole("button", { name: "Pan" })).toHaveAttribute("aria-pressed", "true");
  expect(props().navigationMode).toBe("pan");
  press("Orbit");
  press("Fit subject");
  expect(renderer.fitModel).toHaveBeenCalledOnce();
  for (const name of ["Front", "Right", "Top", "Isometric view"]) press(name);
  expect(renderer.setView.mock.calls).toEqual([["front"], ["side"], ["top"], ["iso"]]);
  fireEvent.click(screen.getByLabelText("Display options"));
  for (const name of ["Floor grid", "Axes", "Wireframe"]) fireEvent.click(screen.getByRole("checkbox", { name }));
  const checkbox = screen.getByRole("checkbox", { name: "Wireframe" });
  checkbox.focus();
  expect(fireEvent.keyDown(checkbox, { key: "Escape", cancelable: true })).toBe(false);
  expect(screen.getByLabelText("Display options")).toHaveFocus();
  expect(checkbox.closest("details")).not.toHaveAttribute("open");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "1080×1920" } });
  expect(screen.getByRole("combobox").parentElement).toContainElement(screen.getByText("1080 × 1920 px"));
  press("Show capture frame");
  expect(props()).toMatchObject({ navigationMode: "orbit", showGrid: true, showAxes: true, wireframe: true,
    showFrame: false, width: 1080, height: 1920 });
});

it("distinguishes the saved frame from camera edits and recalls the original camera", async () => {
  await i18n.changeLanguage("en");
  const model = createSubject();
  const saved = createCameraRecipe(new Box3(new Vector3(-1,-1,-1), new Vector3(1,1,1)), 800,600);
  model.cameras.push(saved);
  const session = { content: { layers: [], frame: { width: 800, height: 600 }, promo: { model } } } as ComponentProps<typeof ModelDocumentEditor>["session"];
  render(<ModelDocumentEditor documentId="doc" initialCameraId={saved.id} session={session}
    variant={{ id: "v", slotId: "slot", label: "Tower", cameraRevision: saved.id, source: { id: "asset", width: 800, height: 600, path: "/saved.png" } }} />);
  const preview = screen.getByRole("button", { name: "Saved framing" });
  const dialog = document.querySelector("dialog")!;
  const showModal = vi.fn(() => dialog.setAttribute("open", ""));
  Object.defineProperty(dialog, "showModal", { value: showModal });
  fireEvent.click(preview);
  expect(showModal).toHaveBeenCalledOnce();
  expect(screen.getByRole("dialog", { name: "Saved framing" })).toContainElement(screen.getByRole("img", { name: "Saved framing" }));
  dialog.removeAttribute("open");
  renderer.matchesCamera.mockReturnValue(true);
  fireEvent.click(screen.getByText("Finish camera gesture"));
  expect(screen.queryByText("Framing changed")).not.toBeInTheDocument();
  renderer.matchesCamera.mockReturnValue(false);
  fireEvent.click(screen.getByText("Finish camera gesture"));
  expect(screen.getByText("Framing changed")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Return to framing" }));
  expect(screen.queryByText("Framing changed")).not.toBeInTheDocument();
});
