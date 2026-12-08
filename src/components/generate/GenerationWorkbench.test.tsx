import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import GenerationWorkbench from "./GenerationWorkbench";

describe("GenerationWorkbench", () => {
  it("leaves the workspace available to the composer without an inspector or parameter drawer", () => {
    render(<MemoryRouter><GenerationWorkbench>{(blocked) => <input aria-label="prompt" disabled={blocked} />}</GenerationWorkbench></MemoryRouter>);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("prompt")).toBeEnabled();
  });
  it("preserves generation mode switching", () => {
    const onModeChange = vi.fn();
    render(<MemoryRouter><GenerationWorkbench onModeChange={onModeChange}>{() => null}</GenerationWorkbench></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /节点|node/i }));
    expect(onModeChange).toHaveBeenCalledWith("nodes");
  });
});
