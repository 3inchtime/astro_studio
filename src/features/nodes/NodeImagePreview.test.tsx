import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import NodeImagePreview from "./NodeImagePreview";
import type { WorkflowGraph } from "./graph";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("./useNodeOriginals", () => ({ useNodeOriginals: () => ({ originalPaths: ["first", "second"] }) }));
vi.mock("../../lib/desktop", () => ({ toAssetUrl: (path: string) => path }));
afterEach(cleanup);

it("uses the output's dimensions in both modes and retains the selected original", () => {
  const onClose = vi.fn();
  render(<NodeImagePreview graph={{} as WorkflowGraph} path="result" onClose={onClose} />);
  const output = screen.getByAltText("nodes.editCompare.result");
  Object.defineProperties(output, { naturalWidth: { value: 900 }, naturalHeight: { value: 1600 } });
  fireEvent.load(output);
  expect(screen.getByRole("dialog").style.getPropertyValue("--image-ratio")).toBe("0.5625");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "second" } });
  fireEvent.click(screen.getByRole("button", { name: "nodes.editCompare.resultMode" }));
  expect(screen.queryByRole("slider")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "nodes.editCompare.compareMode" }));
  expect(screen.getByRole("combobox")).toHaveValue("second");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onClose).toHaveBeenCalledOnce();
});
