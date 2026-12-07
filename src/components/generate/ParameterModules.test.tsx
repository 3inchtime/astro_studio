import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import ParameterModules from "./ParameterModules";

beforeEach(() => localStorage.clear());

it("moves a focused parameter module with the keyboard and restores its order", () => {
  const modules = <ParameterModules model={<input aria-label="test model" defaultValue="my model" />} output={<input aria-label="test output" />} />;
  const { unmount, container } = render(modules);
  const handle = screen.getAllByRole("button")[0];
  handle.focus();
  fireEvent.keyDown(handle, { key: "ArrowDown" });
  expect(container.querySelector("input")).toHaveAccessibleName("test output");
  expect(handle).toHaveFocus();
  expect(screen.getByLabelText("test model")).toHaveValue("my model");
  unmount();
  render(modules);
  expect(screen.getAllByRole("textbox")[0]).toHaveAccessibleName("test output");
});
