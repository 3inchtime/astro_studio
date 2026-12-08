import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { useConfiguredImageModels } from "../../lib/useConfiguredImageModels";
import ConfiguredModelPicker from "./ConfiguredModelPicker";

vi.mock("../../lib/useConfiguredImageModels", () => ({ useConfiguredImageModels: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({
  t: (key: string, options?: { defaultValue?: string; name?: string }) => options?.defaultValue ?? options?.name ?? key,
}) }));

it("groups by configured profile and commits the highlighted choice only on confirmation", () => {
  vi.mocked(useConfiguredImageModels).mockReturnValue({ loading: false, models: [
    { model: "gpt-image-2", provider: "Studio" }, { model: "nano-banana", provider: "Personal" },
  ] });
  const onChange = vi.fn();
  render(<ConfiguredModelPicker label="Model" value="gpt-image-2" editing={false} onChange={onChange} />);
  const trigger = screen.getByRole("combobox", { name: "Model" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  expect(within(screen.getByRole("group", { name: "Studio" })).getByRole("option", { selected: true })).toHaveTextContent("GPT Image 2");
  fireEvent.keyDown(trigger, { key: "End" });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.keyDown(trigger, { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("nano-banana");
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole("listbox")).toBeNull();
});

it("preserves an unavailable name until explicitly reselected and offers a return path to the draft", () => {
  vi.mocked(useConfiguredImageModels).mockReturnValue({ loading: false, models: [] });
  const onChange = vi.fn();
  render(<MemoryRouter initialEntries={["/projects/123/chat"]}>
    <ConfiguredModelPicker label="Model" value="gpt-image-2" unavailableName="Retired model" editing={false} onChange={onChange} />
  </MemoryRouter>);
  const trigger = screen.getByRole("combobox");
  expect(trigger).toBeDisabled();
  expect(trigger).toHaveTextContent("Retired model");
  expect(screen.getByRole("link")).toHaveAttribute("href", "/settings?tab=model&model=gpt-image-2&returnTo=%2Fprojects%2F123%2Fchat");
  expect(onChange).not.toHaveBeenCalled();
});
