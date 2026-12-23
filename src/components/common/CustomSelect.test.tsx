import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CustomSelect from "./CustomSelect";

const choices = ["Auto", "Disabled", "Wide", "Square", "Tall", "Portrait"].map(label =>
  ({ label, value: label.toLowerCase(), disabled: label === "Disabled" }));

function setup(count: number) {
  const onChange = vi.fn();
  render(<CustomSelect label="Size" value="auto" options={choices.slice(0, count)} onChange={onChange} />);
  const trigger = screen.getByRole("button", { name: "Size Auto" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  return { trigger, onChange };
}

describe("parameter choice keyboard controls", () => {
  it.each([3, 6])("moves past disabled choices in a list of %i and returns focus after selecting", count => {
    const { trigger, onChange } = setup(count);
    const control = count === 3 ? screen.getByRole("listbox") : screen.getByRole("combobox");
    expect(control).toHaveFocus();
    fireEvent.keyDown(control, { key: "ArrowDown" });
    expect(control).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Wide" }).id);
    fireEvent.keyDown(control, { key: "Enter" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("wide");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("keeps text composition intact and selects a filtered result on Enter", () => {
    const { trigger, onChange } = setup(6);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "por" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("portrait");
    expect(trigger).toHaveFocus();
  });
});
