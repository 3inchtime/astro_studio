import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render as renderUI, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import NodeCanvas from "./NodeCanvas";
import { inputSignature, makeNode, resolveInputs, type WorkflowGraph } from "./graph";

function render(ui: ReactElement) { return renderUI(<MemoryRouter>{ui}</MemoryRouter>); }
vi.mock("../../lib/useConfiguredImageModels", () => ({
  useConfiguredImageModels: () => ({ models: [{ model: "gpt-image-2", provider: "One" }, { model: "nano-banana-2", provider: "Two" }], loading: false }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, args?: Record<string, string>) => args?.name ? key + "/" + args.name : key }),
}));

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function renderCanvas(busy = false, resultPath?: string) {
  const prompt = makeNode("text", 0, 0);
  const target = { ...makeNode("generate", 400, 0), resultPath };
  let current: WorkflowGraph = { version: 1, nodes: [prompt, target], edges: [] };
  const run = vi.fn();
  function Harness() {
    const [graph, setGraph] = useState(current);
    return <NodeCanvas graph={graph} busyIds={new Set(busy ? [target.id] : [])}
      onChange={next => { current = next; setGraph(next); }} onPick={vi.fn()} onRun={run} />;
  }
  const view = render(<Harness />);
  return { ...view, getGraph: () => current, prompt, target, run };
}

describe("node canvas", () => {
  it("connects a prompt with the keyboard and deletes its incident connections", () => {
    const { container, getGraph, prompt, target } = renderCanvas();
    const cards = container.querySelectorAll<HTMLElement>(".react-flow__node");
    const sourcePort = within(cards[0]).getByLabelText(/nodes.connectOutput/);
    const inputPort = within(cards[1]).getByLabelText(/nodes.connectInput/);
    fireEvent.keyDown(sourcePort, { key: "Enter" });
    fireEvent.keyDown(inputPort, { key: " " });
    expect(getGraph().edges).toEqual([{ source: prompt.id, target: target.id }]);
    fireEvent.change(within(cards[0]).getByRole("textbox", { hidden: true }), {target: {value: "Midnight blue"}});
    expect(getGraph().nodes[0].text).toBe("Midnight blue");
    fireEvent.click(within(cards[0]).getByLabelText("nodes.remove"));
    expect(getGraph().edges).toEqual([]);
    expect(getGraph().nodes.map(node => node.id)).toEqual([target.id]);
    const undo = screen.getByRole("button", { name: "nodes.undoRemove" });
    expect(undo).toHaveFocus();
    fireEvent.keyDown(undo, { key: "z", ctrlKey: true });
    expect(getGraph().nodes[0]).toEqual({ ...prompt, text: "Midnight blue" });
    expect(getGraph().edges).toEqual([{ source: prompt.id, target: target.id }]);
    expect(undo).toBeDisabled();
  });

  it("keeps subsequent text edits when undoing deletion and preserves native text undo", () => {
    const { container, getGraph, target } = renderCanvas();
    const cards = container.querySelectorAll<HTMLElement>(".react-flow__node");
    fireEvent.click(within(cards[1]).getByLabelText("nodes.remove"));
    const prompt = within(cards[0]).getByRole("textbox", { hidden: true });
    fireEvent.change(prompt, { target: { value: "A new description" } });
    fireEvent.keyDown(prompt, { key: "z", metaKey: true });
    expect(getGraph().nodes).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "nodes.undoRemove" }));
    expect(getGraph().nodes[0].text).toBe("A new description");
    expect(getGraph().nodes[1]).toEqual(target);
  });

  it("disables generation and editing on a busy node", () => {
    const { container, getGraph, run } = renderCanvas(true);
    const target = container.querySelectorAll<HTMLElement>(".react-flow__node")[1];
    expect(within(target).getByLabelText("nodes.remove")).toBeDisabled();
    expect(within(target).getByLabelText("nodes.model")).toBeDisabled();
    fireEvent.click(within(target).getByLabelText("nodes.run"));
    expect(run).not.toHaveBeenCalled();
    expect(getGraph().nodes).toHaveLength(2);
  });

  it("keeps the saved model until a configured replacement is selected", () => {
    const { container, getGraph, target, run } = renderCanvas();
    const card = within(container.querySelectorAll<HTMLElement>(".react-flow__node")[1]);
    expect(card.getByLabelText("nodes.run")).toBeDisabled();
    fireEvent.click(card.getByLabelText("nodes.model"));
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(getGraph().nodes[1].model).toBe(target.model);
    fireEvent.click(options[1]);
    expect(getGraph().nodes[1].model).toBe("nano-banana-2");
    expect(card.getByLabelText("nodes.run")).toBeEnabled();
    expect(run).not.toHaveBeenCalled();
  });

  it("starts a variation from a result with an editable prompt and a connected generator", () => {
    const { getGraph, target } = renderCanvas(false, "/output.png");
    fireEvent.click(screen.getByText("nodes.variation"));
    const [prompt, generator] = getGraph().nodes.slice(-2);
    expect(prompt).toMatchObject({ kind: "text", text: "" });
    expect(generator).toMatchObject({ kind: "generate", model: "gpt-image-2" });
    expect(getGraph().edges).toContainEqual({ source: prompt.id, target: generator.id });
    expect(getGraph().edges).toContainEqual({ source: target.id, target: generator.id });
  });

  it("continues from generated reference images in the order displayed on their card", () => {
    const source = makeNode("generate", 0, 0);
    const reference = { ...makeNode("reference", 380, 0), snapshotSourceId: source.id, snapshotRequestId: "job",
      localImages: [{ id: "a", path: "/a.png" }, { id: "b", path: "/b.png" }] };
    let current: WorkflowGraph = { version: 1, nodes: [source, reference], edges: [{ source: source.id, target: reference.id }] };
    function Harness() {
      const [graph, setGraph] = useState(current);
      return <NodeCanvas graph={graph} busyIds={new Set()} onChange={next => { current = next; setGraph(next); }}
        onPick={vi.fn()} onRun={vi.fn()} />;
    }
    const { container } = render(<Harness />);
    expect(screen.getByText("nodes.referenceOrigin.generated")).toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText("nodes.moveUp")[1]);
    fireEvent.click(screen.getByText("nodes.variation"));
    const [prompt, generator] = current.nodes.slice(-2);
    const editor = container.querySelector<HTMLTextAreaElement>(`[data-id="${prompt.id}"] textarea`)!;
    fireEvent.change(editor, { target: { value: "Change the lighting" } });
    expect(resolveInputs(current, generator.id)).toEqual({ prompt: "Change the lighting", paths: ["/b.png", "/a.png"] });
  });

  it("publishes the selected result, marks dependent images stale, and reorders connected and imported images without running", () => {
    const source = { ...makeNode("textToImage", 0, 0), resultPath: "/a", results: ["/a", "/b"] };
    const edit = { ...makeNode("imageToImage", 400, 0), resultPath: "/previous", text: "compose",
      localImages: [{ id: "local", path: "/local" }] };
    let current: WorkflowGraph = { version: 1, nodes: [source, edit], edges: [{ source: source.id, target: edit.id }] };
    current.nodes[1].resultInputs = inputSignature(edit, resolveInputs(current, edit.id));
    const run = vi.fn();
    function Harness() {
      const [graph, setGraph] = useState(current);
      return <NodeCanvas graph={graph} busyIds={new Set()} onChange={next => { current = next; setGraph(next); }} onPick={vi.fn()} onRun={run} />;
    }
    const { container } = render(<Harness />);
    expect(screen.queryByText("nodes.changed")).toBeNull();
    fireEvent.click(container.querySelectorAll<HTMLButtonElement>(".workflow-output-options button")[1]);
    expect(current.nodes[0].resultPath).toBe("/b");
    expect(screen.getByText("nodes.changed")).toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText("nodes.moveUp")[1]);
    expect(resolveInputs(current, edit.id).paths).toEqual(["/local", "/b"]);
    expect(current.nodes[1].resultPath).toBe("/previous");
    expect(run).not.toHaveBeenCalled();
  });

  it("places model, canvas and edit cards side by side so publishing a taller preview cannot cover its neighbor", () => {
    const starter = { ...makeNode("textToImage", -180, 75) };
    let current: WorkflowGraph = { version: 1, nodes: [starter], edges: [] };
    function Harness() {
      const [graph, setGraph] = useState(current);
      return <NodeCanvas graph={graph} busyIds={new Set()} onChange={next => { current = next; setGraph(next); }} onPick={vi.fn()} onRun={vi.fn()} />;
    }
    render(<Harness />);
    const palette = within(screen.getByRole("group", { name: "nodes.add" }));
    for (const kind of ["model", "canvas", "generate"]) fireEvent.click(palette.getByRole("button", { name: "nodes.types." + kind }));
    expect(current.nodes[0]).toEqual(starter);
    for (let i = 1; i < current.nodes.length; i++) {
      const previous = current.nodes[i - 1];
      const width = previous.kind === "textToImage" ? 294 : 272;
      expect(current.nodes[i].y).toBe(starter.y);
      expect(current.nodes[i].x - previous.x).toBeGreaterThanOrEqual(width + 32);
    }
  });

  it("adds the five production node types from the palette", () => {
    const { getGraph } = renderCanvas();
    for (const kind of ["text", "reference", "generate", "model", "canvas"]) {
      fireEvent.click(within(screen.getByRole("group", { name: "nodes.add" })).getByRole("button", { name: "nodes.types." + kind }));
    }
    expect(getGraph().nodes.slice(2).map(node => node.kind)).toEqual(["text", "reference", "generate", "model", "canvas"]);
  });
});

it("opens model selection from the generator and submits the selected models once", () => {
  const prompt = { ...makeNode("text", 0, 0), text: "Rainy city" };
  const source = makeNode("generate", 340, 0);
  const graph: WorkflowGraph = { version: 1, nodes: [prompt,source], edges: [{source:prompt.id,target:source.id}] };
  const run = vi.fn();
  render(<NodeCanvas graph={graph} busyIds={new Set()} onChange={vi.fn()} onPick={vi.fn()} onRun={vi.fn()}
    onCompareRun={run} onCompareRetry={vi.fn()} />);
  fireEvent.click(screen.getByText("nodes.compare.setup"));
  const panel = within(screen.getByRole("dialog"));
  const models = panel.getAllByRole("checkbox");
  expect(models).toHaveLength(2);
  expect(models.every(model => !(model as HTMLInputElement).checked)).toBe(true);
  for (const model of models) fireEvent.click(model);
  fireEvent.click(panel.getByRole("button", {name:"nodes.compare.start"}));
  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls[0][0]).toBe(source.id);
  expect(new Set(run.mock.calls[0][1]).size).toBe(2);
});
