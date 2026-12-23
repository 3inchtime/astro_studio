import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LlmConfigSection } from "./LlmConfigSection";
import { revealLlmApiKey } from "../../features/llm/commands";
import { createDefaultLlmConfig } from "../../lib/llmConfigDefaults";
import type { LlmConfig } from "../../types";

const apiMocks = vi.hoisted(() => ({
  getLlmConfigs: vi.fn(),
  saveLlmConfigs: vi.fn(),
}));

vi.mock("../../features/llm/commands", async (original) => ({
  ...await original<typeof import("../../features/llm/commands")>(),
  revealLlmApiKey: vi.fn(),
}));

vi.mock("../../lib/api", () => ({
  getLlmConfigs: apiMocks.getLlmConfigs,
  saveLlmConfigs: apiMocks.saveLlmConfigs,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function renderSection(configs: LlmConfig[] = []) {
  apiMocks.getLlmConfigs.mockResolvedValue(configs);
  apiMocks.saveLlmConfigs.mockResolvedValue(undefined);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <LlmConfigSection />
    </QueryClientProvider>,
  );
}

describe("LlmConfigSection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(revealLlmApiKey).mockReset();
  });

  it("keeps the optimizer control in settings and the design selectors in their workspaces", async () => {
    renderSection([{ ...createDefaultLlmConfig(), id: "vision", name: "Vision" }]);
    const card = await screen.findByRole("button", { name: "Vision" });
    expect(card).toHaveAccessibleDescription(/settings.llm.optimizerOff/);
    expect(screen.queryByRole("combobox", { name: /promoLayout/ })).toBeNull();
  });

  it("reveals a persisted key on demand, hides it, and keeps clearing explicit", async () => {
    vi.mocked(revealLlmApiKey).mockResolvedValue("fixture-key");
    renderSection([{ ...createDefaultLlmConfig(), id: "vault-llm", name: "Vault helper", api_key_configured: true, api_key_masked: "••••••••" }]);
    const input = await screen.findByPlaceholderText("••••••••");
    expect(input).toHaveValue("");
    expect(revealLlmApiKey).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "settings.llm.showKey" }));
    await waitFor(() => expect(input).toHaveValue("fixture-key"));
    expect(revealLlmApiKey).toHaveBeenCalledWith("vault-llm");
    fireEvent.click(screen.getByRole("button", { name: "settings.llm.hideKey" }));
    expect(input).toHaveValue("");
    expect(screen.queryByRole("button", { name: "credentials.clear" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "settings.llm.showKey" }));
    await screen.findByDisplayValue("fixture-key");
    fireEvent.change(input, { target: { value: "" } });
    expect(screen.getByText("credentials.clearPending")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "settings.llm.saveConfig" }));
    await waitFor(() => expect(apiMocks.saveLlmConfigs).toHaveBeenCalledWith([expect.objectContaining({ api_key: "", credential_update: { action: "clear" } })]));
  });

  it("discards a late reveal after switching services and saves metadata without copying the revealed key", async () => {
    let finish!: (value: string) => void;
    vi.mocked(revealLlmApiKey).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce("fixture-second");
    renderSection(["First", "Second"].map(name => ({
      ...createDefaultLlmConfig(), id: name, name, api_key_configured: true,
    })));
    await screen.findByPlaceholderText("••••••••");
    fireEvent.click(screen.getByRole("button", { name: "settings.llm.showKey" }));
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    await act(async () => finish("fixture-first"));
    expect(screen.queryByDisplayValue("fixture-first")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "settings.llm.showKey" }));
    await screen.findByDisplayValue("fixture-second");
    fireEvent.click(screen.getByRole("button", { name: "settings.llm.saveConfig" }));
    await waitFor(() => expect(apiMocks.saveLlmConfigs).toHaveBeenCalled());
    expect(apiMocks.saveLlmConfigs.mock.lastCall?.[0][1]).toMatchObject({ id: "Second", api_key: "" });
  });

  it("creates disabled configs by default", async () => {
    renderSection();
    await screen.findByText("settings.llm.emptyTitle");
    const add = screen.getByRole("button", { name: "settings.addOptimizationService" });
    expect(add).toHaveTextContent("settings.addOptimizationService");
    fireEvent.click(add);
    expect(screen.getByRole("textbox", { name: "settings.llm.formName" })).toHaveFocus();
    expect(screen.queryByText("settings.llm.emptyTitle")).toBeNull();

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "settings.llm.create" }),
      ).toBeInTheDocument();
    });
  });

  it("preserves failed edits and allows saving them again", async () => {
    renderSection([
      {
        id: "llm-a",
        name: "Prompt Helper",
        protocol: "openai",
        model: "gpt-4o",
        api_key: "sk-llm",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: false,
      },
    ]);
    await screen.findByDisplayValue("Prompt Helper");
    apiMocks.saveLlmConfigs.mockRejectedValueOnce(new Error("Offline"));
    fireEvent.change(screen.getByDisplayValue("Prompt Helper"), {
      target: { value: "Retained edits" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "settings.llm.saveConfig" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "settings.llm.saveError",
    );
    expect(screen.getByDisplayValue("Retained edits")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "settings.llm.saveConfig" }),
    );
    await waitFor(() =>
      expect(apiMocks.saveLlmConfigs).toHaveBeenLastCalledWith([
        expect.objectContaining({ name: "Retained edits" }),
      ]),
    );
  });

  it.each([true, false])(
    "retains edits when toggling enabled=%s fails",
    async (enabled) => {
      renderSection([
        {
          id: "llm-a",
          name: "Prompt Helper",
          protocol: "openai",
          model: "gpt-4o",
          api_key: "sk-llm",
          base_url: "https://api.openai.com/v1",
          capability: "text",
          enabled,
        },
      ]);
      await screen.findByDisplayValue("Prompt Helper");
      fireEvent.change(screen.getByDisplayValue("Prompt Helper"), {
        target: { value: "Unsaved name" },
      });
      apiMocks.saveLlmConfigs.mockRejectedValueOnce(new Error("Offline"));
      fireEvent.click(
        screen.getByRole("button", {
          name: enabled ? "settings.llm.disableOptimizer" : "settings.llm.enableOptimizer",
        }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "settings.llm.saveError",
      );
      expect(screen.getByDisplayValue("Unsaved name")).toBeInTheDocument();
      expect(
        screen.getByRole("button", {
          name: enabled ? "settings.llm.disableOptimizer" : "settings.llm.enableOptimizer",
        }),
      ).toBeEnabled();
    },
  );

  it("blocks switching configurations while saving and retains the failed draft", async () => {
    renderSection(
      ["A", "B"].map((name) => ({
        id: name,
        name: `Helper ${name}`,
        protocol: "openai",
        model: "gpt-4o",
        api_key: "key",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: false,
      })),
    );
    await screen.findByDisplayValue("Helper A");
    let rejectSave!: (error: Error) => void;
    apiMocks.saveLlmConfigs.mockReturnValueOnce(
      new Promise<void>((_, reject) => {
        rejectSave = reject;
      }),
    );
    fireEvent.change(screen.getByDisplayValue("Helper A"), {
      target: { value: "Retained pending draft" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "settings.llm.saveConfig" }),
    );
    await screen.findByRole("status");
    const otherConfig = screen.getByRole("button", {
      name: "Helper B",
    });
    fireEvent.click(otherConfig);
    fireEvent.keyDown(otherConfig, { key: "Enter" });
    fireEvent.keyDown(otherConfig, { key: " " });
    expect(
      screen.getByDisplayValue("Retained pending draft"),
    ).toBeInTheDocument();
    expect(otherConfig).toBeDisabled();
    await act(async () => rejectSave(new Error("Offline")));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "settings.llm.saveError",
    );
    expect(
      screen.getByDisplayValue("Retained pending draft"),
    ).toBeInTheDocument();
    expect(otherConfig).toBeEnabled();
  });

  it("shows the delete button clearly", async () => {
    renderSection([
      {
        id: "llm-a",
        name: "Prompt Helper",
        protocol: "openai",
        model: "gpt-4o",
        api_key: "sk-llm",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: false,
      },
    ]);

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Prompt Helper",
        }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("button", { name: "settings.llm.deleteTitle" }),
    ).toBeInTheDocument();
  });

  it("deletes an llm config", async () => {
    renderSection([
      {
        id: "llm-a",
        name: "Prompt Helper",
        protocol: "openai",
        model: "gpt-4o",
        api_key: "sk-llm",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: false,
      },
    ]);

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Prompt Helper",
        }),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "settings.llm.deleteTitle" }),
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "settings.llm.deleteTitle" })[1],
    );

    await waitFor(() => {
      expect(apiMocks.saveLlmConfigs).toHaveBeenCalledWith([]);
    });
  });

  it("can disable an enabled llm config", async () => {
    renderSection([
      {
        id: "llm-a",
        name: "Prompt Helper",
        protocol: "openai",
        model: "gpt-4o",
        api_key: "sk-llm",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: true,
      },
    ]);

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Prompt Helper",
        }),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "settings.llm.disableOptimizer" }),
    );

    await waitFor(() => {
      expect(apiMocks.saveLlmConfigs).toHaveBeenCalledWith([
        expect.objectContaining({
          id: "llm-a",
          enabled: false,
        }),
      ]);
    });
  });

  it("blocks enabling a second text config", async () => {
    renderSection([
      {
        id: "text-a",
        name: "Text A",
        protocol: "openai",
        model: "gpt-4o",
        api_key: "sk-a",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: true,
      },
      {
        id: "text-b",
        name: "Text B",
        protocol: "openai",
        model: "gpt-4o-mini",
        api_key: "sk-b",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: false,
      },
    ]);

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Text A",
        }),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Text B",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "settings.llm.enableOptimizer" }),
    );

    await waitFor(() => {
      expect(
        screen.getByText("settings.llm.enableTextLimit"),
      ).toBeInTheDocument();
    });
    expect(apiMocks.saveLlmConfigs).not.toHaveBeenCalled();
  });

  it("blocks enabling a multimodal config when the total enabled limit is reached", async () => {
    renderSection([
      {
        id: "text-a",
        name: "Text A",
        protocol: "openai",
        model: "gpt-4o",
        api_key: "sk-a",
        base_url: "https://api.openai.com/v1",
        capability: "text",
        enabled: true,
      },
      {
        id: "multi-a",
        name: "Vision A",
        protocol: "openai",
        model: "gpt-4.1",
        api_key: "sk-b",
        base_url: "https://api.openai.com/v1",
        capability: "multimodal",
        enabled: true,
      },
      {
        id: "multi-b",
        name: "Vision B",
        protocol: "openai",
        model: "gpt-4.1-mini",
        api_key: "sk-c",
        base_url: "https://api.openai.com/v1",
        capability: "multimodal",
        enabled: false,
      },
    ]);

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Vision B",
        }),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Vision B",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "settings.llm.enableOptimizer" }),
    );

    await waitFor(() => {
      expect(
        screen.getByText("settings.llm.enableCombinationLimit"),
      ).toBeInTheDocument();
    });
    expect(apiMocks.saveLlmConfigs).not.toHaveBeenCalled();
  });
});
