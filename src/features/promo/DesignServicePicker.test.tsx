import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { getDesignLlmSelection, setDesignLlmSelection, getModelingEffort, setModelingEffort } from "../llm/commands";
import { createDefaultLlmConfig } from "../../lib/llmConfigDefaults";
import { DesignServicePicker } from "./DesignServicePicker";

vi.mock("../llm/commands", () => ({
  getDesignLlmSelection: vi.fn(),
  getModelingEffort: vi.fn(),
  setModelingEffort: vi.fn(),
  setDesignLlmSelection: vi.fn(),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeEach(() => vi.resetAllMocks());
function renderPickers(model = "vision") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const text = { ...createDefaultLlmConfig(), id: "text", name: "Writer", model: "write" };
  const vision = {
    ...text,
    id: "vision",
    name: "Camera",
    model,
    capability: "multimodal" as const,
  };
  client.setQueryData(["llm-configs"], [text, vision]);
  render(
    <QueryClientProvider client={client}>
      <DesignServicePicker role="modeling" />
      <DesignServicePicker role="layout" />
    </QueryClientProvider>,
  );
  return {
    layout: screen.getByRole("combobox", { name: "promoLayout.layoutLlm" }),
    modeling: screen.getByRole("combobox", { name: "promoLayout.modelingLlm" }),
  };
}

it("assigns a design-only service per task, allows sharing and resets one independently", async () => {
  vi.mocked(getDesignLlmSelection).mockResolvedValue(null);
  vi.mocked(setDesignLlmSelection).mockResolvedValue();
  const { layout, modeling } = renderPickers();
  await waitFor(() => expect(modeling).toBeEnabled());
  expect(within(modeling).queryByRole("option", { name: /Writer/ })).toBeNull();
  expect(within(layout).getByRole("option", { name: /Writer/ })).toBeInTheDocument();
  fireEvent.change(modeling, { target: { value: "vision" } });
  await waitFor(() => expect(setDesignLlmSelection).toHaveBeenCalledWith("modeling", "vision"));
  fireEvent.change(layout, { target: { value: "vision" } });
  await waitFor(() => expect(setDesignLlmSelection).toHaveBeenCalledWith("layout", "vision"));
  await waitFor(() => expect(layout).toBeEnabled());
  fireEvent.change(layout, { target: { value: "" } });
  await waitFor(() => expect(setDesignLlmSelection).toHaveBeenCalledWith("layout", null));
  expect(modeling).toHaveValue("vision");
});

it("shows a missing selection and restores the saved value when a change fails", async () => {
  vi.mocked(getDesignLlmSelection).mockImplementation(async (role) =>
    role === "layout" ? "gone" : null,
  );
  vi.mocked(setDesignLlmSelection).mockRejectedValue(new Error("disk unavailable"));
  const { layout } = renderPickers();
  await waitFor(() => expect(layout).toHaveValue("gone"));
  expect(
    within(layout).getByRole("option", { name: "promoLayout.designLlmUnavailable" }),
  ).toBeDisabled();
  fireEvent.change(layout, { target: { value: "text" } });
  expect(await screen.findByRole("alert")).toHaveTextContent("settings.llm.saveError");
  expect(layout).toHaveValue("gone");
});

it("loads and changes modeling effort for the selected DeepSeek service", async () => {
  vi.mocked(getDesignLlmSelection).mockResolvedValue("vision");
  vi.mocked(getModelingEffort).mockResolvedValue("low");
  vi.mocked(setModelingEffort).mockResolvedValue("max");
  renderPickers("deepseek-flash");
  const effort = await screen.findByRole("combobox", { name: "promoLayout.effortLabel" });
  await waitFor(() => expect(effort).toHaveValue("low"));
  fireEvent.change(effort, { target: { value: "max" } });
  await waitFor(() => expect(setModelingEffort).toHaveBeenCalledWith("vision", "deepseek-flash", "max"));
  await waitFor(() => expect(effort).toBeEnabled());
  expect(effort).toHaveValue("max");
});
