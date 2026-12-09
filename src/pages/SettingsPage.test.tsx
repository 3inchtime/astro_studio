import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "./SettingsPage";
import { LayoutContext } from "../components/layout/AppLayout";

const getFontSize = vi.fn();
const getImageModel = vi.fn();
const getLogSettings = vi.fn();
const getLlmConfigs = vi.fn();
const getLogs = vi.fn();
const getModelProviderProfiles = vi.fn();
const getRuntimeLogs = vi.fn();
const getTrashSettings = vi.fn();
const onRuntimeLog = vi.fn();
const clearLogs = vi.fn();
const saveModelProviderProfiles = vi.fn();
const createModelProviderProfile = vi.fn();
const deleteModelProviderProfile = vi.fn();
const setActiveModelProvider = vi.fn();
const saveImageModel = vi.fn();
const saveLlmConfigs = vi.fn();
const getVersion = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: {
      changeLanguage: vi.fn(),
      language: "en",
      resolvedLanguage: "en",
    },
    t: (key: string, options?: { count?: number; name?: string }) =>
      key === "theme.select" ? `Select ${options?.name}` : options?.count === undefined ? key : `${key} ${options.count}`,
  }),
}));

vi.mock("../lib/api", () => ({
  clearLogs: (...args: unknown[]) => clearLogs(...args),
  getFontSize: (...args: unknown[]) => getFontSize(...args),
  getImageModel: (...args: unknown[]) => getImageModel(...args),
  getLlmConfigs: (...args: unknown[]) => getLlmConfigs(...args),
  getLogs: (...args: unknown[]) => getLogs(...args),
  getLogSettings: (...args: unknown[]) => getLogSettings(...args),
  getModelProviderProfiles: (...args: unknown[]) => getModelProviderProfiles(...args),
  getRuntimeLogs: (...args: unknown[]) => getRuntimeLogs(...args),
  getTrashSettings: (...args: unknown[]) => getTrashSettings(...args),
  onRuntimeLog: (...args: unknown[]) => onRuntimeLog(...args),
  readLogResponseFile: vi.fn(),
  saveImageModel: (...args: unknown[]) => saveImageModel(...args),
  saveFontSize: vi.fn(),
  saveLlmConfigs: (...args: unknown[]) => saveLlmConfigs(...args),
  saveModelProviderProfiles: (...args: unknown[]) => saveModelProviderProfiles(...args),
  createModelProviderProfile: (...args: unknown[]) => createModelProviderProfile(...args),
  deleteModelProviderProfile: (...args: unknown[]) => deleteModelProviderProfile(...args),
  setActiveModelProvider: (...args: unknown[]) => setActiveModelProvider(...args),
  saveLogSettings: vi.fn(),
  saveTrashSettings: vi.fn(),
}));

vi.mock("@tauri-apps/api/app", () => ({
  getVersion: () => getVersion(),
}));

const openAiProviderState = {
  active_provider_id: "openai-official",
  profiles: [
    {
      id: "openai-official",
      name: "OpenAI Official",
      api_key: "openai-key",
      endpoint_settings: {
        mode: "base_url",
        base_url: "https://api.openai.com/v1",
        generation_url: "https://api.openai.com/v1/images/generations",
        edit_url: "https://api.openai.com/v1/images/edits",
      },
    },
    {
      id: "company-gateway",
      name: "Company Gateway",
      api_key: "gateway-key",
      endpoint_settings: {
        mode: "full_url",
        base_url: "https://gateway.example/v1",
        generation_url: "https://gateway.example/generate",
        edit_url: "https://gateway.example/edit",
      },
    },
  ],
} as const;

const geminiProviderState = {
  active_provider_id: "gemini-official",
  profiles: [
    {
      id: "gemini-official",
      name: "Gemini Official",
      api_key: "gemini-key",
      endpoint_settings: {
        mode: "base_url",
        base_url: "https://generativelanguage.googleapis.com/v1beta/models",
        generation_url:
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent",
        edit_url:
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent",
      },
    },
  ],
} as const;

function renderWithProviders(ui: ReactElement, initialEntry = "/settings") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function renderSettingsPage() {
  renderWithProviders(<SettingsPage />);
}

function renderSettingsPageWithUpdatesUnsupported() {
  renderWithProviders(
    <LayoutContext.Provider
      value={{
        activeProjectId: null,
        setActiveProjectId: vi.fn(),
        activeConversationId: null,
        setActiveConversationId: vi.fn(),
        refreshConversations: vi.fn(),
        updateSupported: false,
        checkForUpdates: vi.fn(),
      }}
    >
      <SettingsPage />
    </LayoutContext.Provider>,
  );
}

async function clickGoogleModel(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Google" }));
  const card = await screen.findByRole("button", { name });
  await act(async () => {
    fireEvent.click(card);
  });
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

describe("SettingsPage logs", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    clearLogs.mockReset();
    getFontSize.mockReset();
    getImageModel.mockReset();
    getLogSettings.mockReset();
    getLlmConfigs.mockReset();
    getLogs.mockReset();
    getModelProviderProfiles.mockReset();
    getRuntimeLogs.mockReset();
    getTrashSettings.mockReset();
    onRuntimeLog.mockReset();
    saveImageModel.mockReset();
    saveLlmConfigs.mockReset();
    saveModelProviderProfiles.mockReset();
    createModelProviderProfile.mockReset();
    deleteModelProviderProfile.mockReset();
    setActiveModelProvider.mockReset();
    getVersion.mockReset();
    writeText.mockReset();

    clearLogs.mockResolvedValue(1);
    getModelProviderProfiles.mockImplementation(async (model: string) =>
      model === "nano-banana" ? geminiProviderState : openAiProviderState,
    );
    saveModelProviderProfiles.mockImplementation(async (_model: string, state: unknown) => state);
    createModelProviderProfile.mockResolvedValue({
      active_provider_id: "openai-official",
      profiles: [
        ...openAiProviderState.profiles,
        {
          id: "new-provider",
          name: "New Provider",
          api_key: "",
          endpoint_settings: {
            mode: "base_url",
            base_url: "https://api.openai.com/v1",
            generation_url: "https://api.openai.com/v1/images/generations",
            edit_url: "https://api.openai.com/v1/images/edits",
          },
        },
      ],
    });
    deleteModelProviderProfile.mockResolvedValue({
      active_provider_id: "openai-official",
      profiles: [openAiProviderState.profiles[0]],
    });
    setActiveModelProvider.mockResolvedValue({
      ...openAiProviderState,
      active_provider_id: "company-gateway",
    });
    getVersion.mockResolvedValue("0.0.23");
    getFontSize.mockResolvedValue("medium");
    getImageModel.mockResolvedValue("gpt-image-2");
    getLlmConfigs.mockResolvedValue([]);
    getLogSettings.mockResolvedValue({ enabled: true, retention_days: 7 });
    getLogs.mockResolvedValue({ logs: [], total: 0, page: 1, page_size: 20 });
    getTrashSettings.mockResolvedValue({ retention_days: 30 });
    getRuntimeLogs.mockResolvedValue([
      {
        sequence: 1,
        timestamp: "2026-04-28T09:00:00.000Z",
        level: "info",
        target: "astro_studio",
        message: "older log",
      },
      {
        sequence: 2,
        timestamp: "2026-04-28T09:01:00.000Z",
        level: "warn",
        target: "astro_studio",
        message: "fresh log",
      },
    ]);
    onRuntimeLog.mockResolvedValue(vi.fn());
    writeText.mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText },
    });
  });

  it("opens the requested model settings without replacing it with the saved default", async () => {
    renderWithProviders(<SettingsPage/>, "/settings?tab=model&model=nano-banana&returnTo=%2Fgenerate");
    await waitFor(()=>expect(getModelProviderProfiles).toHaveBeenCalledWith("nano-banana"));
    expect(await screen.findByRole("button",{name:"Nano Banana"})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByRole("button",{name:"generate.returnToDraft"})).toBeInTheDocument();
  });

  it("focuses retention days when opened from the trash link", async () => {
    renderWithProviders(<SettingsPage />, "/settings?tab=general#trash-retention");
    expect(await screen.findByRole("spinbutton", { name: "settings.trashRetention" })).toHaveFocus();
  });

  it("summarizes a missing local asset and retains the original path", async () => {
    const message = "File does not exist at path: /Users/example/Downloads/sample.png";
    getRuntimeLogs.mockResolvedValue([{ sequence: 3, level: "error", timestamp: "2026-12-08", target: "tauri::protocol::asset", message }]);
    renderWithProviders(<SettingsPage />, "/settings?tab=logs");
    const detail = (await screen.findByText(message)).closest("details");
    expect(detail).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("log.missingAsset"));
    expect(detail).toHaveAttribute("open");
  });

  it("shows the newest runtime logs at the top", async () => {
    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "log.title" }));

    const freshLog = await screen.findByText("fresh log");
    const olderLog = screen.getByText("older log");

    expect(
      freshLog.compareDocumentPosition(olderLog) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("renders a top settings navigation and switches sections from it", async () => {
    renderSettingsPage();

    const settingsNav = screen.getByRole("navigation", { name: "settings.sections" });

    expect(
      within(settingsNav).getByRole("button", { name: "settings.general" }),
    ).toHaveAttribute("aria-current", "page");

    await act(async () => {
      fireEvent.click(
        within(settingsNav).getByRole("button", { name: "settings.modelConfig" }),
      );
    });

    expect(
      await screen.findByRole("heading", { name: "settings.imageGenerationConfig" }),
    ).toBeInTheDocument();
  });

  it("shows the runtime app version in general settings", async () => {
    renderSettingsPage();

    expect(await screen.findByText("v0.0.23")).toBeInTheDocument();
  });

  it("hides update checks when updater support is disabled for the platform", async () => {
    renderSettingsPageWithUpdatesUnsupported();

    expect(await screen.findByText("v0.0.23")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "update.check" })).not.toBeInTheDocument();
  });

  it("offers system appearance and persists appearance independently of accent", async () => {
    localStorage.clear();

    renderSettingsPage();

    expect(
      screen.getByRole("heading", { name: "settings.theme" }),
    ).toBeInTheDocument();

    const choices = within(screen.getByRole("group", { name: "settings.theme" }));
    expect(choices.getAllByRole("button")).toHaveLength(3);
    const accents = screen.getAllByRole("radio").filter(input => input.getAttribute("name") === "studio-accent");
    expect(accents).toHaveLength(6);
    fireEvent.click(accents[2]);
    expect(choices.getByRole("button", { name: "Select Day mode" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(choices.getByRole("button", { name: "Select Night mode" }));

    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute("data-theme", "pure-black");
      expect(localStorage.getItem("astro-theme")).toBe("pure-black");
      expect(document.documentElement).toHaveAttribute("data-accent", "blue");
    });
  });

  it("copies the visible runtime logs", async () => {
    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "log.title" }));

    await screen.findByText("fresh log");
    fireEvent.click(screen.getByRole("button", { name: "log.copyRuntimeLogs" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        [
          "[2026-04-28T09:01:00.000Z] [WARN] astro_studio",
          "fresh log",
          "",
          "[2026-04-28T09:00:00.000Z] [INFO] astro_studio",
          "older log",
        ].join("\n"),
      );
    });
  });

  it("copies the selected persisted log detail", async () => {
    getLogs.mockResolvedValue({
      logs: [
        {
          id: "log-1",
          timestamp: "2026-04-28T09:02:00.000Z",
          log_type: "generation",
          level: "error",
          message: "persisted failure",
          generation_id: "generation-1",
          metadata: "{\"reason\":\"bad request\"}",
          response_file: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });

    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "log.title" }));

    fireEvent.click(await screen.findByRole("button", { name: "persisted failure" }));
    fireEvent.click(screen.getByRole("button", { name: "log.copyLog" }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        [
          "Time: 2026-04-28T09:02:00.000Z",
          "Type: generation",
          "Level: ERROR",
          "Generation ID: generation-1",
          "Message:",
          "persisted failure",
          "",
          "Metadata:",
          "{",
          "  \"reason\": \"bad request\"",
          "}",
        ].join("\n"),
      );
    });
  });

  it("clears all persisted logs immediately when confirmed", async () => {
    getLogs.mockResolvedValue({
      logs: [
        {
          id: "log-1",
          timestamp: "2026-04-28T09:02:00.000Z",
          log_type: "generation",
          level: "error",
          message: "persisted failure",
          generation_id: null,
          metadata: null,
          response_file: null,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });

    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "log.title" }));

    await screen.findByRole("button", { name: "persisted failure" });
    fireEvent.click(screen.getByRole("button", { name: "log.clearLogs" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "log.clearLogs" }));

    await waitFor(() => {
      expect(clearLogs).toHaveBeenCalledWith(0);
      expect(screen.queryByText("persisted failure")).not.toBeInTheDocument();
      expect(screen.getByText("log.noLogs")).toBeInTheDocument();
    });
  });

  it("browses Google models without changing or saving the selected model", async () => {
    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    expect(await screen.findByRole("button", { name: "OpenAI" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Nano Banana" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Google" }));
    expect(screen.queryByRole("button", { name: "GPT Image 2" })).toBeNull();
    expect(getModelProviderProfiles).not.toHaveBeenCalledWith("nano-banana");
    expect(saveImageModel).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("button", { name: "Nano Banana" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Nano Banana 2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Nano Banana Pro" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "settings.model" })).not.toBeInTheDocument();
  });

  it("renders every registered model from the shared catalog", async () => {
    vi.resetModules();
    vi.doMock("../lib/modelCatalog", async (importOriginal) => {
      const actual = await importOriginal<typeof import("../lib/modelCatalog")>();
      const IMAGE_MODEL_CATALOG = [
        {
          id: "gpt-image-2",
          label: "GPT Image 2",
          provider: "openai",
          providerModelId: "gpt-image-2",
          supportsEdit: true,
          connectionDefaults: {
            baseUrl: "https://api.openai.com/v1",
            generationUrl: "https://api.openai.com/v1/images/generations",
            editUrl: "https://api.openai.com/v1/images/edits",
          },
          parameterDefaults: {},
          parameterCapabilities: {},
        },
        {
          id: "catalog-test-model",
          label: "Catalog Test Model",
          provider: "test-provider",
          providerModelId: "provider-test-model",
          supportsEdit: false,
          connectionDefaults: {
            baseUrl: "https://example.com/v1",
            generationUrl: "https://example.com/v1/images/generations",
            editUrl: "https://example.com/v1/images/edits",
          },
          parameterDefaults: {},
          parameterCapabilities: {},
        },
      ];

      return {
        ...actual,
        IMAGE_MODEL_CATALOG,
        getImageModelCatalogEntry: (model: string) =>
          IMAGE_MODEL_CATALOG.find((entry) => entry.id === model) ??
          IMAGE_MODEL_CATALOG[0],
      };
    });

    const { default: CatalogSettingsPage } = await import("./SettingsPage");

    renderWithProviders(<CatalogSettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    expect(await screen.findByRole("button", { name: "GPT Image 2" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "test-provider" }));
    expect(
      screen.getByRole("button", { name: "Catalog Test Model" }),
    ).toBeInTheDocument();

    vi.doUnmock("../lib/modelCatalog");
  });

  it("defines label, provider, and edit support metadata for every registered model", async () => {
    const { IMAGE_MODEL_CATALOG, getImageModelCatalogEntry } = await import("../lib/modelCatalog");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(IMAGE_MODEL_CATALOG).not.toHaveLength(0);
    for (const entry of IMAGE_MODEL_CATALOG) {
      expect(entry.label).toBeTruthy();
      expect(typeof entry.label).toBe("string");
      expect(entry.provider).toBeTruthy();
      expect(typeof entry.provider).toBe("string");
      expect(typeof entry.supportsEdit).toBe("boolean");
    }

    expect(getImageModelCatalogEntry("missing-model" as never).id).toBe("gpt-image-2");
    expect(consoleError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining("Unknown image model"),
      }),
    );

    consoleError.mockRestore();
  });

  it("reads provider settings only when opened and offers a retry for a failed read", async () => {
    getModelProviderProfiles.mockRejectedValueOnce(new Error("local read failed"));
    renderSettingsPage();
    await screen.findByRole("button", { name: "settings.modelConfig" });
    expect(getModelProviderProfiles).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("credentials.providerLoadFailed");
    expect(screen.queryByRole("button", { name: "settings.saveProvider" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "studio.settings.retry" }));
    expect(await screen.findByDisplayValue("OpenAI Official")).toBeInTheDocument();
  });

  it("loads provider profiles for the selected model", async () => {
    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    expect(
      await screen.findByRole("button", { name: "OpenAI Official" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Company Gateway" }),
    ).toBeInTheDocument();
    expect(getModelProviderProfiles).toHaveBeenCalledWith("gpt-image-2");
  });

  it("ignores stale async provider profiles from a previous model selection", async () => {
    const gptProfiles = createDeferred<typeof openAiProviderState>();
    const geminiProfiles = createDeferred<typeof geminiProviderState>();

    getModelProviderProfiles.mockImplementation((model: string) =>
      model === "gpt-image-2" ? gptProfiles.promise : geminiProfiles.promise,
    );

    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    await clickGoogleModel("Nano Banana");

    await act(async () => {
      geminiProfiles.resolve(geminiProviderState);
    });

    fireEvent.click(screen.getByRole("button", { name: "settings.showKey" }));

    await waitFor(() => {
      expect(screen.getByDisplayValue("gemini-key")).toBeInTheDocument();
      expect(
        screen.getByDisplayValue(
          "https://generativelanguage.googleapis.com/v1beta/models",
        ),
      ).toBeInTheDocument();
    });

    await act(async () => {
      gptProfiles.resolve(openAiProviderState);
    });

    expect(screen.getByDisplayValue("gemini-key")).toBeInTheDocument();
    expect(screen.queryByText("OpenAI Official")).not.toBeInTheDocument();
    expect(
      screen.getByDisplayValue(
        "https://generativelanguage.googleapis.com/v1beta/models",
      ),
    ).toBeInTheDocument();
  });

  it("resets provider fields to the selected model defaults while loading", async () => {
    const geminiProfiles = createDeferred<typeof geminiProviderState>();

    getModelProviderProfiles.mockImplementation((model: string) =>
      model === "nano-banana" ? geminiProfiles.promise : Promise.resolve(openAiProviderState),
    );

    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    await screen.findByDisplayValue("https://api.openai.com/v1");
    fireEvent.click(screen.getByRole("button", { name: "settings.showKey" }));
    expect(screen.getByDisplayValue("openai-key")).toBeInTheDocument();

    await clickGoogleModel("Nano Banana");

    expect(screen.getByDisplayValue("Default")).toBeInTheDocument();
    expect(
      screen.getByDisplayValue(
        "https://generativelanguage.googleapis.com/v1beta/models",
      ),
    ).toBeInTheDocument();

    await act(async () => {
      geminiProfiles.resolve(geminiProviderState);
    });

    expect(await screen.findByDisplayValue("Gemini Official")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "settings.showKey" }));
    expect(screen.getByDisplayValue("gemini-key")).toBeInTheDocument();
  });

  it("keeps provider edits after a failed save and supports retry with pending feedback", async () => {
    const save = createDeferred<typeof openAiProviderState>();
    saveModelProviderProfiles.mockRejectedValueOnce(new Error("Offline"));
    saveModelProviderProfiles.mockReturnValueOnce(save.promise);
    renderSettingsPage();
    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));
    await screen.findByDisplayValue("OpenAI Official");
    fireEvent.change(screen.getByDisplayValue("OpenAI Official"), { target: { value: "My provider" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.saveProvider" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("studio.settings.saveFailed");
    expect(screen.getByDisplayValue("My provider")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "studio.settings.retry" }));
    expect(await screen.findByRole("status")).toHaveTextContent("studio.settings.saving");
    expect(screen.getByRole("button", { name: "settings.saveProvider" })).toBeDisabled();
    await act(async () => { save.resolve(openAiProviderState); });
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(saveModelProviderProfiles).toHaveBeenCalledTimes(2);
  });

  it("shows unsaved provider edits until a successful save completes", async () => {
    const pending = createDeferred<typeof openAiProviderState>();
    saveModelProviderProfiles.mockReturnValueOnce(pending.promise);
    renderSettingsPage();
    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));
    const name = await screen.findByDisplayValue("OpenAI Official");
    expect(screen.queryByText("studio.settings.unsaved")).not.toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Studio provider" } });
    expect(screen.getByText("studio.settings.unsaved")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "settings.saveProvider" }));
    expect(screen.getByRole("status")).toHaveTextContent("studio.settings.saving");
    await act(async () => pending.resolve(openAiProviderState));
    expect(screen.queryByText("studio.settings.unsaved")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("studio.settings.savedLocally");
  });

  it("validates endpoint fields locally before allowing a provider save", async () => {
    renderSettingsPage();
    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));
    await screen.findByDisplayValue("OpenAI Official");
    const endpoint = screen.getByDisplayValue("https://api.openai.com/v1");
    fireEvent.change(endpoint, { target: { value: "file:///bad-endpoint" } });
    expect(screen.getByLabelText("settings.endpoint")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("studio.settings.invalidEndpoint")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "settings.saveProvider" }));
    expect(saveModelProviderProfiles).not.toHaveBeenCalled();
    fireEvent.change(endpoint, { target: { value: "https://gateway.example/v1" } });
    fireEvent.change(screen.getByDisplayValue("OpenAI Official"), { target: { value: "   " } });
    expect(screen.getByText("studio.settings.nameRequired")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "settings.saveProvider" })).toBeDisabled();
  });

  it("clears a failed retry when the user changes the draft, and saves the latest values", async () => {
    saveModelProviderProfiles.mockRejectedValueOnce(new Error("Offline"));
    renderSettingsPage();
    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));
    const name = await screen.findByDisplayValue("OpenAI Official");
    fireEvent.change(name, { target: { value: "First draft" } });
    fireEvent.click(screen.getByRole("button", { name: "settings.saveProvider" }));
    await screen.findByRole("alert");
    fireEvent.change(name, { target: { value: "Latest draft" } });
    expect(screen.queryByRole("button", { name: "studio.settings.retry" })).not.toBeInTheDocument();
    expect(screen.getByText("studio.settings.unsaved")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "settings.saveProvider" }));
    await waitFor(() => expect(saveModelProviderProfiles).toHaveBeenLastCalledWith(
      "gpt-image-2",
      expect.objectContaining({ profiles: expect.arrayContaining([expect.objectContaining({ name: "Latest draft" })]) }),
    ));
  });

  it("saves edits to the selected provider profile", async () => {
    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    await screen.findByRole("button", { name: "OpenAI Official" });
    fireEvent.click(screen.getByRole("button", { name: "Company Gateway" }));
    fireEvent.change(screen.getByDisplayValue("Company Gateway"), {
      target: { value: "Renamed Gateway" },
    });
    fireEvent.click(screen.getByRole("button", { name: "settings.saveProvider" }));

    await waitFor(() => {
      expect(saveModelProviderProfiles).toHaveBeenCalledWith(
        "gpt-image-2",
        expect.objectContaining({
          active_provider_id: "openai-official",
          profiles: expect.arrayContaining([
            expect.objectContaining({ id: "company-gateway", name: "Renamed Gateway" }),
          ]),
        }),
      );
    });
  });

  it("creates a provider for editing without activating it, then activates and deletes providers", async () => {
    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    await screen.findByRole("button", { name: "OpenAI Official" });
    fireEvent.click(screen.getByRole("button", { name: "settings.newProvider" }));
    await waitFor(() => {
      expect(createModelProviderProfile).toHaveBeenCalledWith("gpt-image-2", "New Provider");
      expect(screen.getByDisplayValue("New Provider")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "OpenAI Official" }).parentElement).toHaveTextContent(
      "settings.activeProvider",
    );
    expect(screen.getByRole("button", { name: "New Provider" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "settings.activateProvider" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Company Gateway" }));
    fireEvent.click(screen.getByRole("button", { name: "settings.activateProvider" }));
    await waitFor(() =>
      expect(setActiveModelProvider).toHaveBeenCalledWith("gpt-image-2", "company-gateway"),
    );

    fireEvent.click(screen.getByRole("button", { name: "settings.deleteProvider" }));
    await waitFor(() =>
      expect(deleteModelProviderProfile).toHaveBeenCalledWith("gpt-image-2", "company-gateway"),
    );
  });

  it("does not let a late persisted model overwrite a manual selection", async () => {
    const persistedModel = createDeferred<string>();

    getImageModel.mockReturnValue(persistedModel.promise);

    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    await clickGoogleModel("Nano Banana");

    await waitFor(() => {
      expect(getModelProviderProfiles).toHaveBeenCalledWith("nano-banana");
    });

    await act(async () => {
      persistedModel.resolve("nano-banana-pro");
    });

    expect(screen.getByRole("button", { name: "Nano Banana" })).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Nano Banana Pro" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByDisplayValue(
        "https://generativelanguage.googleapis.com/v1beta/models",
      ),
    ).toBeInTheDocument();
  });

  it("ignores late provider save completions after switching to another model", async () => {
    const providerSave = createDeferred<typeof openAiProviderState>();

    saveModelProviderProfiles.mockReturnValue(providerSave.promise);

    renderSettingsPage();

    fireEvent.click(screen.getByRole("button", { name: "settings.modelConfig" }));

    await screen.findByRole("button", { name: "OpenAI Official" });
    fireEvent.click(screen.getByRole("button", { name: "settings.showKey" }));
    fireEvent.change(screen.getByDisplayValue("openai-key"), {
      target: { value: "pending-openai-key" },
    });
    fireEvent.click(screen.getByRole("button", { name: "settings.saveProvider" }));

    await clickGoogleModel("Nano Banana");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Nano Banana" })).toHaveAttribute("aria-pressed", "true");
      expect(
        screen.getByDisplayValue(
          "https://generativelanguage.googleapis.com/v1beta/models",
        ),
      ).toBeInTheDocument();
    });

    await act(async () => {
      providerSave.resolve(openAiProviderState);
    });

    expect(screen.queryAllByText("settings.saved")).toHaveLength(0);
    expect(
      screen.getByDisplayValue(
        "https://generativelanguage.googleapis.com/v1beta/models",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "settings.showKey" }));
    expect(screen.getByDisplayValue("gemini-key")).toBeInTheDocument();
    expect(
      screen.queryByDisplayValue("pending-openai-key"),
    ).not.toBeInTheDocument();
  });
});
