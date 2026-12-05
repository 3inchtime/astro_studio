import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createDefaultLlmConfig } from "../../lib/llmConfigDefaults";
import { listAvailableLlmModels, type AvailableLlmModel } from "../../features/llm/commands";
import { LlmModelField } from "./LlmModelField";
vi.mock("../../features/llm/commands", () => ({ listAvailableLlmModels: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

it("changes model and capability only after the user chooses a returned ID", async () => {
  const config = { ...createDefaultLlmConfig(), model: "custom", capability: "multimodal" as const };
  const change = vi.fn();
  vi.mocked(listAvailableLlmModels).mockResolvedValue([
    { id: "flash", imageInput: true },
    { id: "pro", imageInput: false },
    { id: "manual", imageInput: null },
  ]);
  render(<LlmModelField config={config} onChange={change} />);
  fireEvent.click(screen.getByRole("button"));
  const select = await screen.findByRole("combobox");
  expect(change).not.toHaveBeenCalled();
  for (const [id, capability] of [
    ["pro", "text"],
    ["flash", "multimodal"],
    ["manual", "multimodal"],
  ]) {
    fireEvent.change(select, { target: { value: id } });
    expect(change).toHaveBeenLastCalledWith({ ...config, model: id, capability });
  }
});

it("discards late results when the service changes and keeps manual entry on failure", async () => {
  const config = createDefaultLlmConfig(),
    change = vi.fn();
  let complete!: (rows: AvailableLlmModel[]) => void;
  vi.mocked(listAvailableLlmModels).mockImplementationOnce(
    () =>
      new Promise((r) => {
        complete = r;
      }),
  );
  const { rerender } = render(<LlmModelField config={config} onChange={change} />);
  fireEvent.click(screen.getByRole("button"));
  rerender(<LlmModelField config={{ ...config, base_url: "https://example.test" }} onChange={change} />);
  await act(async () => complete([{ id: "wrong", imageInput: true }]));
  expect(screen.queryByRole("combobox")).toBeNull();
  vi.mocked(listAvailableLlmModels).mockRejectedValueOnce({ kind: "Api", detail: { status: 401 } });
  fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("status")).toHaveTextContent("modelListAuth");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "custom" } });
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ model: "custom" }));
});
