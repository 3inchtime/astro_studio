import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { getViewportForBounds } from "@xyflow/react";
import { cleanup, fireEvent, render as renderUI, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import NodeCanvas from "./NodeCanvas";
import { makeNode, type WorkflowGraph } from "./graph";
import { publishFrameBranch } from "./graphComposition";

function render(ui: ReactElement) { return renderUI(<MemoryRouter>{ui}</MemoryRouter>); }
vi.mock("../../lib/useConfiguredImageModels", () => ({
  useConfiguredImageModels: () => ({ models: [], loading: false }),
}));

const fitView = vi.hoisted(() => vi.fn());
vi.mock("@xyflow/react", async importOriginal => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return { ...actual, useReactFlow: () => ({ ...actual.useReactFlow(), fitView }) };
});
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeAll(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function setup() {
  const onChange = vi.fn();
  const { container } = render(<NodeCanvas graph={{ version: 1, nodes: [], edges: [] }}
    viewportRef={{ current: { x: 25, y: -10, zoom: 0.5 } }} busyIds={new Set()}
    onPick={vi.fn()} onRun={vi.fn()} onChange={onChange} />);
  const rect = new DOMRect(100, 50, 800, 600);
  for (const element of container.querySelectorAll(".workflow-viewport, .react-flow")) {
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);
  }
  const button = screen.getByRole("button", { name: "nodes.types.text" });
  button.setPointerCapture = vi.fn();
  return { onChange, button };
}

const down = { pointerId: 3, isPrimary: true, button: 0, clientX: 25, clientY: 70 };
const up = { ...down, clientX: 400, clientY: 240 };

it.each(["mouse", "touch", "pen"])("places a %s drop exactly once using the panned and zoomed viewport", pointerType => {
  const { onChange, button } = setup();
  fireEvent.pointerDown(button, { ...down, pointerType });
  fireEvent.pointerMove(button, { ...up, pointerType });
  expect(document.querySelector(".workflow-drag-preview")).toBeVisible();
  fireEvent.pointerUp(button, { ...up, pointerType });
  fireEvent.click(button, { detail: 1 });
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange.mock.calls[0][0].nodes).toMatchObject([{ kind: "text", x: 550, y: 400 }]);
  expect(document.querySelector(".workflow-drag-preview")).toBeNull();
});

it("cancels interrupted and outside drops while preserving taps and keyboard activation", () => {
  const { onChange, button } = setup();
  for (const interrupt of ["cancel", "lostCapture", "escape", "outside"]) {
    fireEvent.pointerDown(button, down);
    fireEvent.pointerMove(button, up);
    if (interrupt === "cancel") fireEvent.pointerCancel(button, up);
    if (interrupt === "lostCapture") fireEvent.lostPointerCapture(button, up);
    if (interrupt === "escape") fireEvent.keyDown(button, { key: "Escape" });
    fireEvent.pointerUp(button, { ...up, clientX: interrupt === "outside" ? 901 : up.clientX });
    fireEvent.click(button, { detail: 1 });
    expect(onChange).not.toHaveBeenCalled();
  }
  fireEvent.click(button, { detail: 0 });
  fireEvent.pointerDown(button, down);
  fireEvent.pointerUp(button, { ...down, clientX: down.clientX + 2 });
  fireEvent.click(button, { detail: 1 });
  expect(onChange).toHaveBeenCalledTimes(2);
});

it("brings the new framing branch into view once and preserves zoom when replacing its image", () => {
  const source = makeNode("model", 100, 40);
  const unrelated = makeNode("text", -2000, 0);
  const graph: WorkflowGraph = { version: 1, nodes: [unrelated, source], edges: [] };
  const view = (graph: WorkflowGraph) => <MemoryRouter>
    <NodeCanvas graph={graph} busyIds={new Set()} onPick={vi.fn()} onRun={vi.fn()} onChange={vi.fn()} />
  </MemoryRouter>;
  const ui = renderUI(view(graph));
  fitView.mockClear();
  const published = publishFrameBranch(graph, source, "first.png");
  ui.rerender(view(published));
  expect(fitView).toHaveBeenCalledTimes(1);
  expect(fitView.mock.lastCall![0].nodes.map((node: { id: string }) => node.id)).toEqual(
    published.nodes.filter(node => node !== unrelated).map(node => node.id),
  );
  ui.rerender(view(publishFrameBranch(published, source, "update.png")));
  expect(fitView).toHaveBeenCalledTimes(1);
});

it("fits widely separated nodes below 20% using an accessible icon button", () => {
  setup();
  const fit = screen.getByRole("button", { name: "nodes.fit" });
  expect(fit.textContent).toBe("");
  expect(fit).toHaveAttribute("title", "nodes.fit");
  fireEvent.click(fit);
  const options = fitView.mock.lastCall![0];
  expect(options.nodes).toBeUndefined();
  const bounds = { x: -10000, y: -5000, width: 25000, height: 12000 };
  const { x, y, zoom } = getViewportForBounds(bounds, 800, 600, options.minZoom, options.maxZoom, options.padding);
  expect(zoom).toBeLessThan(0.2);
  expect(x + bounds.x * zoom).toBeGreaterThan(0);
  expect(y + bounds.y * zoom).toBeGreaterThan(0);
  expect(x + (bounds.x + bounds.width) * zoom).toBeLessThan(800);
  expect(y + (bounds.y + bounds.height) * zoom).toBeLessThan(600);
});
