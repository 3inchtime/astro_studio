import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps, Ref } from "react";
import { useEffect, useImperativeHandle } from "react";
import { expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import ModelDocumentEditor from "./ModelDocumentEditor";
import { Box3, Vector3 } from "three";
import { createCameraRecipe } from "./cameraRecipe";
import { createSubject } from "./types";
import { IMAGE_MODEL_CATALOG } from "../../../lib/modelCatalog";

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

it("shows one upload action until a model is present", async () => {
  await i18n.changeLanguage("en");
  const session = { content: { layers: [], frame: { width: 1024, height: 1024 } } } as ComponentProps<typeof ModelDocumentEditor>["session"];
  render(<ModelDocumentEditor documentId="doc" variant={{ id: "v", slotId: "slot", label: "Scene" }} session={session} />);
  expect(screen.getAllByRole("button", { name: "Upload model" })).toHaveLength(1);
  expect(screen.getByText(/256 MiB/)).toBeVisible();
});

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

it("frames every image preset at exact integer dimensions and retains the document size", async () => {
  await i18n.changeLanguage("en");
  const session = { content: { layers: [], frame: { width: 811, height: 613 }, promo: { model: createSubject() } } } as ComponentProps<typeof ModelDocumentEditor>["session"];
  render(<ModelDocumentEditor documentId="doc" variant={{ id: "v", slotId: "slot", label: "Scene" }} session={session} />);
  const select = screen.getByRole<HTMLSelectElement>("combobox");
  const options = Array.from(select.options);
  const ratios = new Set(IMAGE_MODEL_CATALOG.flatMap(model => model.parameterCapabilities.aspectRatios ?? []));
  expect(options.map(option => option.text)).toEqual(expect.arrayContaining([...ratios]));
  for (const ratio of ratios) {
    const [horizontal, vertical] = ratio.split(":").map(Number);
    const value = options.find(option => option.text === ratio)!.value;
    fireEvent.change(select, { target: { value } });
    const { width, height } = JSON.parse(screen.getByTestId("viewport").textContent!);
    expect([width, height].every(n => Number.isInteger(n) && n > 0 && n <= 8192)).toBe(true);
    expect(width * height).toBeLessThanOrEqual(16_777_216);
    expect(width * vertical).toBe(height * horizontal);
  }
  fireEvent.change(select, { target: { value: "811×613" } });
  expect(JSON.parse(screen.getByTestId("viewport").textContent!)).toMatchObject({ width: 811, height: 613 });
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
