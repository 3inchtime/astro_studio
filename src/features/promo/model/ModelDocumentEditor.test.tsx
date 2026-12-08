import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps, Ref } from "react";
import { useEffect, useImperativeHandle } from "react";
import { expect, it, vi } from "vitest";
import i18n from "../../../i18n";
import ModelDocumentEditor from "./ModelDocumentEditor";
import { createSubject } from "./types";

const renderer = vi.hoisted(() => ({ fitModel: vi.fn(), setView: vi.fn() }));
vi.mock("./SceneView", () => ({
  SceneView: ({ ref, readyChange, ...props }: {
    ref: Ref<typeof renderer>;
    readyChange: (ready: boolean) => void;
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
    return <output data-testid="viewport">{JSON.stringify(props)}</output>;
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
  press("Show capture frame");
  expect(props()).toMatchObject({ navigationMode: "orbit", showGrid: true, showAxes: true, wireframe: true,
    showFrame: false, width: 1080, height: 1920 });
});
