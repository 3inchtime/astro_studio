import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ControlTooltip from "./ControlTooltip";

describe("control names on demand", () => {
  it("names icon controls on focus and dismisses on Escape or focus exit", () => {
    render(<><button aria-label="Copy image"><svg /></button><button>Next</button><ControlTooltip /></>);
    const icon = screen.getByRole("button", { name: "Copy image" });
    fireEvent.focusIn(icon);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Copy image");
    fireEvent.keyDown(icon, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.focusIn(icon);
    fireEvent.focusOut(icon, { relatedTarget: screen.getByText("Next") });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
  it("does not repeat visible text or show a disabled command as available", () => {
    render(<><button aria-label="Save">Save</button><button disabled aria-label="Delete"><svg /></button><ControlTooltip /></>);
    fireEvent.pointerOver(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.pointerOver(screen.getByRole("button", { name: "Delete" }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
