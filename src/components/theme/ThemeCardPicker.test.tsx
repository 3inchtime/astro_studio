import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ThemeCardPicker } from "./ThemeCardPicker";

const t = (key: string, options?: { name: string }) =>
  key === "theme.select" ? `Select ${options?.name}` : key;

describe("appearance choices", () => {
  it("names each option and marks the active night mode", () => {
    const onSelect = vi.fn();
    render(<ThemeCardPicker selectedThemeId="pure-black" t={t} onSelect={onSelect} />);

    const choices = within(screen.getByRole("group", { name: "settings.theme" }));
    expect(choices.getAllByRole("button")).toHaveLength(3);
    const day = choices.getByRole("button", { name: "Select Day mode", pressed: false });
    expect(day).toHaveTextContent("Day mode");
    expect(day).toHaveAttribute("title", "Select Day mode");
    expect(choices.getByRole("button", { name: "Select Night mode", pressed: true })).toHaveAttribute("title", "Select Night mode");

    fireEvent.click(day);
    expect(onSelect).toHaveBeenCalledWith("pure-light");
  });
});
