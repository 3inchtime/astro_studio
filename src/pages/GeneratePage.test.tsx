import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { getImageModelCatalogEntry } from "../lib/modelCatalog";
import GeneratePage from "./GeneratePage";

vi.mock("../features/nodes/NodeWorkspace", () => ({ default: () => <section>test node workspace</section> }));

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});

function TestWrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

async function chooseModel(model: string) {
  const picker = screen.getByLabelText("Model");
  await waitFor(() => expect(picker).toBeEnabled());
  fireEvent.click(picker);
  fireEvent.click(await screen.findByRole("option", { name: getImageModelCatalogEntry(model).i18nKey }));
}

const getConversationGenerations = vi.fn();
const listGenerationJobs = vi.fn();
const getImageModel = vi.fn();
const getModelProviderProfiles = vi.fn();
const navigate = vi.fn();
const getGenerationRecipe = vi.fn();
const getGenerationRecipeForRequest = vi.fn();
const listRecipeProviders = vi.fn();
vi.mock("../lib/recipeApi", async () => ({
  ...(await vi.importActual<typeof import("../lib/recipeApi")>(
    "../lib/recipeApi",
  )),
  getGenerationRecipe: (...args: unknown[]) => getGenerationRecipe(...args),
  getGenerationRecipeForRequest: (...args: unknown[]) => getGenerationRecipeForRequest(...args),
  listRecipeProviders: (...args: unknown[]) => listRecipeProviders(...args),
}));
const saveImageModel = vi.fn();
const generateImage = vi.fn();
const editImage = vi.fn();
const pickSourceImages = vi.fn();
const onGenerationJob = vi.fn();
const onGenerationComplete = vi.fn();
const onGenerationFailed = vi.fn();
const onGenerationPartial = vi.fn().mockResolvedValue(() => {});
const createPromptFavorite = vi.fn();
const getPromptFavorites = vi.fn();
const deletePromptFavorite = vi.fn();
const getLlmConfigs = vi.fn().mockResolvedValue([]);
const optimizePrompt = vi.fn();
const startPromptAgentSession = vi.fn();
const sendPromptAgentMessage = vi.fn();
const acceptPromptAgentDraft = vi.fn();
const cancelPromptAgentSession = vi.fn();
const getPromptAgentSession = vi.fn();
const consumePendingPrompt = vi.fn();
const useLocation = vi.fn<() => { state: unknown; pathname?: string; key?: string }>(() => ({ state: null }));
let activeProjectId: string | null = "project-1";
let activeConversationId: string | null = "conversation-1";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      ({
        "generate.placeholder": "Describe the image you want to generate...",
        "generate.editPlaceholder":
          "Describe how you want to edit these source images...",
        "generate.modelLabel": "Model",
        "generate.sizeLabel": "Size",
        "generate.aspectRatioLabel": "Aspect ratio",
        "generate.resolutionLabel": "Resolution",
        "generate.qualityLabel": "Quality",
        "generate.countLabel": "Count",
        "generate.formatLabel": "Format",
        "generate.backgroundLabel": "Background",
        "generate.moderationLabel": "Moderation",
        "generate.compressionLabel": "Compression",
        "generate.inputFidelityLabel": "Input fidelity",
        "generate.llm.optimize": "Optimize",
        "generate.llm.optimizeTitle": "Optimize prompt with AI",
        "generate.llm.optimizeWithImages": "Optimize with image context",
        "generate.llm.emptyPrompt": "Enter a prompt before optimizing.",
        "generate.llm.noPromptConfig":
          "Enable a text or multimodal LLM in Settings before optimizing prompts.",
        "generate.llm.noMultimodalConfig":
          "Enable a multimodal LLM in Settings before optimizing with image context.",
        "generate.llm.selectConfigFirst": "Select an LLM before optimizing.",
        "generate.llm.generating":
          "Wait for the current generation to finish before optimizing.",
        "generate.parametersLabel": "Generation parameters",
        "generate.submit": "Generate",
        "generate.mode.direct": "Direct",
        "generate.mode.deepThinking": "Deep thinking",
        "generate.agent.selectLlm":
          "Select an enabled LLM before using deep thinking mode.",
        "generate.agent.thinking": "Thinking through the prompt...",
        "generate.agent.finalPrompt": "Final prompt",
        "generate.agent.acceptAndGenerate": "Accept and generate",
        "generate.agent.continueRefining": "Continue refining",
        "generate.agent.editManually": "Edit manually",
        "generate.uploadSource": "Upload Source",
        "generate.clearSources": "Clear sources",
        "generate.editingPrompt": "Editing previous prompt",
        "generate.cancelEditPrompt": "Cancel edit",
        "generate.favoritePrompt": "Favorite prompt",
        "generate.removePromptFavorite": "Remove prompt favorite",
        "generate.promptFavorites": "Prompt favorites",
        "generate.promptFavoritesCount": `${options?.count} saved`,
        "generate.noPromptFavorites": "No prompt favorites yet",
        "generate.deletePromptFavorite": "Delete prompt favorite",
        "generate.closePromptFavorites": "Close prompt favorites",
        "generate.editingSources":
          options?.count === 1
            ? "Editing 1 source image"
            : `Editing ${options?.count} source images`,
        "generate.editPrompt": "Edit prompt",
        "generate.auto": "Auto",
        "generate.square": "Square",
        "generate.landscape": "Landscape",
        "generate.portrait": "Portrait",
        "generate.size.square1k": "Square 1K",
        "generate.size.landscape1k": "Landscape 1K",
        "generate.size.portrait1k": "Portrait 1K",
        "generate.size.square2k": "Square 2K",
        "generate.size.landscape2k": "Landscape 2K",
        "generate.size.landscape4k": "Landscape 4K",
        "generate.size.portrait4k": "Portrait 4K",
        "generate.quality.auto": "Auto",
        "generate.quality.high": "High",
        "generate.quality.medium": "Medium",
        "generate.quality.low": "Low",
        "generate.countValue": `${options?.count} images`,
        "generate.format.png": "PNG",
        "generate.format.jpeg": "JPEG",
        "generate.format.webp": "WEBP",
        "generate.background.auto": "Auto",
        "generate.background.opaque": "Opaque",
        "generate.background.transparent": "Transparent",
        "generate.moderation.auto": "Auto",
        "generate.moderation.low": "Low",
        "generate.inputFidelity.high": "High",
        "generate.inputFidelity.low": "Low",
      })[key] ?? key,
  }),
}));

vi.mock("../lib/api", () => ({
  listGenerationJobs: (...args: unknown[]) => listGenerationJobs(...args),
  getModelProviderProfiles: (...args: unknown[]) => getModelProviderProfiles(...args),
  createPromptFavorite: (...args: unknown[]) => createPromptFavorite(...args),
  deleteGeneration: vi.fn(),
  deletePromptFavorite: (...args: unknown[]) => deletePromptFavorite(...args),
  editImage: (...args: unknown[]) => editImage(...args),
  generateImage: (...args: unknown[]) => generateImage(...args),
  getConversationGenerations: (...args: unknown[]) =>
    getConversationGenerations(...args),
  getImageModel: (...args: unknown[]) => getImageModel(...args),
  getPromptFavorites: (...args: unknown[]) => getPromptFavorites(...args),
  getLlmConfigs: (...args: unknown[]) => getLlmConfigs(...args),
  optimizePrompt: (...args: unknown[]) => optimizePrompt(...args),
  startPromptAgentSession: (...args: unknown[]) =>
    startPromptAgentSession(...args),
  sendPromptAgentMessage: (...args: unknown[]) =>
    sendPromptAgentMessage(...args),
  acceptPromptAgentDraft: (...args: unknown[]) =>
    acceptPromptAgentDraft(...args),
  cancelPromptAgentSession: (...args: unknown[]) =>
    cancelPromptAgentSession(...args),
  getPromptAgentSession: (...args: unknown[]) => getPromptAgentSession(...args),
  onGenerationJob: (...args: unknown[]) => onGenerationJob(...args),
  onGenerationComplete: (...args: unknown[]) => onGenerationComplete(...args),
  onGenerationPartial: (...args: unknown[]) => onGenerationPartial(...args),
  onGenerationFailed: (...args: unknown[]) => onGenerationFailed(...args),
  saveImageModel: (...args: unknown[]) => saveImageModel(...args),
  messageImageToEditSource: (image: {
    path: string;
    imageId?: string;
    generationId?: string;
  }) => ({
    id: `${image.imageId ?? image.generationId ?? "source"}:${image.path}`,
    path: image.path,
    label: image.path.split("/").pop() ?? "source-image",
    imageId: image.imageId,
    generationId: image.generationId,
  }),
  pickSourceImages: (...args: unknown[]) => pickSourceImages(...args),
  toAssetUrl: (path: string) => path,
}));

vi.mock("../lib/editSources", () => ({
  consumePendingEditSources: () => [],
}));

vi.mock("../lib/pendingPrompt", () => ({
  consumePendingPrompt: () => consumePendingPrompt(),
}));

vi.mock("react-router-dom", async () => {
  const actual =
    await vi.importActual<typeof import("react-router-dom")>(
      "react-router-dom",
    );
  return {
    ...actual,
    useLocation: () => useLocation(),
    useNavigate: () => navigate,
  };
});

vi.mock("../components/layout/AppLayout", () => ({
  useLayoutContext: () => ({
    activeProjectId,
    activeConversationId,
    setActiveConversationId: vi.fn(),
    refreshConversations: vi.fn(),
  }),
}));

vi.mock("../components/common/ConfirmDialog", () => ({
  default: ({
    open,
    confirmLabel,
    onConfirm,
    onCancel,
  }: {
    open: boolean;
    confirmLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
  }) =>
    open ? (
      <div role="dialog">
        <button onClick={onConfirm}>{confirmLabel}</button>
        <button onClick={onCancel}>Cancel dialog</button>
      </div>
    ) : null,
}));

vi.mock("../components/generate/MessageBubble", () => ({
  default: ({
    message,
    onEditImage,
    onEditPrompt,
    onFavoritePrompt,
    isPromptFavorited,
    onRetry,
    agentMessage,
    onAcceptAgentDraft,
  }: {
    agentMessage?: import("../types").PromptAgentMessage;
    onAcceptAgentDraft?: (message: import("../types").PromptAgentMessage) => void;
    message: {
      id: string;
      role: string;
      content: string;
      status?: string;
      images?: Array<{
        path: string;
        imageId: string;
        generationId: string;
      }>;
    };
    onEditImage?: (image: {
      path: string;
      imageId: string;
      generationId: string;
    }) => void;
    onEditPrompt?: (message: {
      id: string;
      role: string;
      content: string;
    }) => void;
    onFavoritePrompt?: (message: {
      id: string;
      role: string;
      content: string;
    }) => void;
    isPromptFavorited?: boolean;
    onRetry?: (message: unknown) => void;
  }) =>
    agentMessage ? <button onClick={() => onAcceptAgentDraft?.(agentMessage)}>Accept and generate</button> : message.role === "user" ? (
      <div>
        <button onClick={() => onEditPrompt?.(message)}>Edit prompt</button>
        <button onClick={() => onFavoritePrompt?.(message)}>
          {isPromptFavorited ? "Remove prompt favorite" : "Favorite prompt"}
        </button>
      </div>
    ) : message.images?.[0] ? (
      <div>
        <span>{message.images[0].path}</span>
        <button onClick={() => onEditImage?.(message.images![0])}>
          Edit image
        </button>
      </div>
    ) : message.status === "failed" ? <button onClick={() => onRetry?.(message)}>Retry failed generation</button> : null,
}));

vi.mock("../components/lightbox/Lightbox", () => ({
  default: () => null,
}));

vi.mock("../components/favorites/FolderSelector", () => ({
  default: () => null,
}));

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

function chooseParameter(label: string, value: string) {
  const trigger = screen.getByRole("button", { name: label, hidden: true });
  fireEvent.mouseDown(trigger);
  fireEvent.click(trigger);
  const option = screen.getAllByRole("option").find(element => element.getAttribute("value") === value);
  if (!option) throw new Error(`Missing ${label} option ${value}`);
  fireEvent.click(option);
}

describe("GeneratePage", () => {
  it("keeps the current draft when cancelling an interrupted retry and hides the design mode entry", async () => {
    const view = render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByPlaceholderText("Describe the image you want to generate..."), { target: { value: "My new draft" } });
    getGenerationRecipe.mockResolvedValue({ version: 1, generation_id: "interrupted", provenance: "legacy",
      prompt: "Earlier request", model: "gpt-image-2", request_kind: "generate", source_image_paths: [],
      warnings: ["legacy_incomplete", "provider_outcome_unknown"], options: {} });
    useLocation.mockReturnValue({ key: "cancel-review", state: { recipeGenerationId: "interrupted", recipeMode: "edit" } });
    view.rerender(<GeneratePage />);
    expect(await screen.findByRole("dialog", {name: "recipe.retrySettings"})).toBeInTheDocument();
    expect(screen.getByDisplayValue("My new draft")).toBeInTheDocument();
    fireEvent.keyDown(document, {key: "Escape"});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("My new draft")).toBeInTheDocument();
    expect(screen.getByRole("button", {name: "Generate"})).toBeEnabled();
    expect(screen.queryByRole("button", {name: "promoLayout.workspace"})).not.toBeInTheDocument();
    expect(generateImage).not.toHaveBeenCalled();
    expect(editImage).not.toHaveBeenCalled();
  });
  it("restores the traditional prompt after editing in node mode", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });
    const prompt = await screen.findByPlaceholderText("Describe the image you want to generate...");
    fireEvent.change(prompt, { target: { value: "Keep my traditional draft" } });
    fireEvent.click(screen.getByRole("button", { name: "nodes.nodeMode" }));
    expect(await screen.findByText("test node workspace")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Keep my traditional draft")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "nodes.traditional" }));
    expect(screen.getByDisplayValue("Keep my traditional draft")).toBeInTheDocument();
  });

  it("restores each conversation's own unsent draft across navigation", async () => {
    const view = render(<StrictMode><GeneratePage /></StrictMode>, { wrapper: TestWrapper });
    const input = () => screen.getByPlaceholderText("Describe the image you want to generate...");
    fireEvent.change(input(), { target: { value: "Draft for conversation one" } });
    activeConversationId = "conversation-2";
    view.rerender(<StrictMode><GeneratePage /></StrictMode>);
    expect(input()).toHaveValue("");
    fireEvent.change(input(), { target: { value: "Draft for conversation two" } });
    activeConversationId = "conversation-1";
    view.rerender(<StrictMode><GeneratePage /></StrictMode>);
    await waitFor(() => expect(input()).toHaveValue("Draft for conversation one"));
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("consumes a regenerate navigation once even after the session remounts", async () => {
    const state = { recipeGenerationId: "saved", recipeMode: "generate" };
    useLocation.mockReturnValue({ key: "recipe-entry", state });
    getGenerationRecipe.mockResolvedValue({ version: 1, generation_id: "saved", provenance: "job",
      prompt: "Use saved parameters", model: "gpt-image-2", request_kind: "generate", provider_profile_id: "saved-profile",
      source_image_paths: [], warnings: [], options: { size: "1024x1024", quality: "high", image_count: 1 } });
    const mounted = render(<GeneratePage />, {wrapper: TestWrapper});
    await waitFor(() => expect(generateImage).toHaveBeenCalledTimes(1));
    mounted.unmount();
    useLocation.mockReturnValue({ key: "recipe-entry", state: { ...state } });
    render(<GeneratePage />, {wrapper: TestWrapper});
    await act(async () => {});
    expect(getGenerationRecipe).toHaveBeenCalledTimes(1);
    expect(generateImage).toHaveBeenCalledTimes(1);
  });

  it("reviews persisted failed recipes before retrying an unknown provider outcome", async () => {
    getConversationGenerations.mockResolvedValue([{generation:{id:"failed-saved",prompt:"Saved failed prompt",engine:"gpt-image-2",status:"failed",size:"1024x1024",quality:"high",background:"auto",output_format:"png",moderation:"auto",input_fidelity:"high",image_count:1,source_image_paths:[],created_at:"2026-11-13",request_metadata:JSON.stringify({model:"gpt-image-2",project_id:"project-1",conversation_id:"conversation-1"})},images:[]}]);
    getGenerationRecipe.mockResolvedValue({version:1,generation_id:"failed-saved",provenance:"job",prompt:"Saved failed prompt",model:"gpt-image-2",request_kind:"generate",provider_profile_id:"saved-profile",source_image_paths:[],warnings:["provider_outcome_unknown"],options:{size:"1024x1024",quality:"high",image_count:1}});
    render(<GeneratePage/>,{wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button",{name:"Retry failed generation"}));
    await waitFor(()=>expect(getGenerationRecipe).toHaveBeenCalledWith("failed-saved"));
    expect(generateImage).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("requires explicit confirmation before retrying an in-memory unknown network outcome", async () => {
    generateImage.mockRejectedValue({kind:"Network",detail:{message:"connection lost"}});
    render(<GeneratePage/>,{wrapper:TestWrapper});
    fireEvent.change(screen.getByPlaceholderText("Describe the image you want to generate..."),{target:{value:"Unknown result prompt"}});
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    fireEvent.click(await screen.findByRole("button",{name:"Retry failed generation"}));
    expect(generateImage).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button",{name:"generate.confirmUnknownRetry"})).toBeInTheDocument();
  });

  it("keeps a full recipe draft through provider settings without generating automatically", async () => {
    getModelProviderProfiles.mockResolvedValue({active_provider_id:"saved-profile",profiles:[]});
    getGenerationRecipe.mockResolvedValue({version:1,generation_id:"saved",provenance:"job",prompt:"Keep this draft",model:"gpt-image-2.6-flare",request_kind:"edit",provider_profile_id:"saved-profile",source_image_paths:["/tmp/first.png","/tmp/second.png"],warnings:[],options:{size:"1024x1024",quality:"high",background:"opaque",output_format:"webp",output_compression:73,moderation:"auto",input_fidelity:"high",image_count:2,advanced_options:{markupPath:"/tmp/overlay.png",complexity:"high"}}});
    useLocation.mockReturnValue({state:{recipeGenerationId:"saved",recipeMode:"edit"}});
    const view=render(<GeneratePage/>,{wrapper:TestWrapper});
    await screen.findByDisplayValue("Keep this draft");
    await screen.findByRole("button",{name:"generate.configureProvider"});
    expect(screen.queryByRole("button",{name:"Generate"})).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Keep this draft")).toBeInTheDocument();
    expect(editImage).not.toHaveBeenCalled();expect(generateImage).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button",{name:"generate.configureProvider"}));
    expect(navigate).toHaveBeenCalledWith(expect.stringContaining("model=gpt-image-2.6-flare"));
    view.unmount();useLocation.mockReturnValue({state:{recipeGenerationId:"saved",recipeMode:"generate"}});queryClient.clear();
    getModelProviderProfiles.mockResolvedValue({active_provider_id:"saved-profile",profiles:[{id:"saved-profile",name:"Configured",api_key:"",api_key_configured:true,endpoint_settings:{mode:"base_url",base_url:"https://example.test/v1",generation_url:"",edit_url:""}}]});
    render(<GeneratePage/>,{wrapper:TestWrapper});
    await screen.findByDisplayValue("Keep this draft");expect(editImage).not.toHaveBeenCalled();
    await waitFor(()=>expect(screen.getByRole("button",{name:"Generate"})).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(editImage).toHaveBeenCalledWith(expect.objectContaining({prompt:"Keep this draft",model:"gpt-image-2.6-flare",providerProfileId:"saved-profile",sourceGenerationId:"saved",sourceImagePaths:["/tmp/first.png","/tmp/second.png"],quality:"high",imageCount:2,outputCompression:73,advancedOptions:{markupPath:"/tmp/overlay.png",complexity:"high"}})));
  });

  it("keeps a settings handoff in its originating project when another chat opens first", async () => {
    getModelProviderProfiles.mockResolvedValue({ active_provider_id: "saved-profile", profiles: [] });
    useLocation.mockReturnValue({ pathname: "/projects/project-1/chat/conversation-1", state: null });
    const view = render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByPlaceholderText("Describe the image you want to generate..."), { target: { value: "Private draft for first project" } });
    fireEvent.click(await screen.findByRole("button", { name: "generate.configureProvider" }));
    view.unmount();
    useLocation.mockReturnValue({ pathname: "/projects/project-2/chat/conversation-2", state: null });
    const other = render(<GeneratePage />, { wrapper: TestWrapper });
    expect(screen.getByPlaceholderText("Describe the image you want to generate...")).toHaveValue("");
    other.unmount();
    useLocation.mockReturnValue({ pathname: "/projects/project-1/chat/conversation-1", state: null });
    render(<GeneratePage />, { wrapper: TestWrapper });
    await screen.findByDisplayValue("Private draft for first project");
  });

  it("restores the original conversation when returning from provider settings", async () => {
    activeProjectId = null;
    getModelProviderProfiles.mockResolvedValue({ active_provider_id: "saved-profile", profiles: [] });
    useLocation.mockReturnValue({ pathname: "/generate", state: null });
    const view = render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByPlaceholderText("Describe the image you want to generate..."), { target: { value: "Continue my conversation" } });
    fireEvent.click(await screen.findByRole("button", { name: "generate.configureProvider" }));
    view.unmount();
    navigate.mockClear();
    activeConversationId = null;
    render(<GeneratePage />, { wrapper: TestWrapper });
    await screen.findByDisplayValue("Continue my conversation");
    expect(navigate).toHaveBeenCalledWith("/generate", {
      replace: true, state: { activateConversationId: "conversation-1" },
    });
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("retries the edited in-memory request instead of its original ancestor", async () => {
    getGenerationRecipe.mockResolvedValue({ version: 1, generation_id: "original", provenance: "job", prompt: "Original prompt", model: "gpt-image-2", request_kind: "generate", provider_profile_id: "saved-profile", source_image_paths: [], warnings: [], options: { size: "1024x1024", quality: "high", image_count: 1 } });
    useLocation.mockReturnValue({ state: { recipeGenerationId: "original", recipeMode: "edit" } });
    generateImage.mockRejectedValueOnce(new Error("Provider rejected request"));
    render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByDisplayValue("Original prompt"), { target: { value: "Edited prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry failed generation" }));
    await waitFor(() => expect(generateImage).toHaveBeenCalledTimes(2));
    expect(generateImage.mock.calls[1][0]).toMatchObject({ prompt: "Edited prompt", quality: "high", providerProfileId: "saved-profile" });
    expect(generateImage.mock.calls[1][0].clientRequestId).not.toBe(generateImage.mock.calls[0][0].clientRequestId);
  });

  it("resolves an immediate retry to its persisted failed attempt", async () => {
    const original = { version: 1, generation_id: "original", provenance: "job", prompt: "Original prompt", model: "gpt-image-2", request_kind: "generate", provider_profile_id: "saved-profile", source_image_paths: [], warnings: [], options: { size: "1024x1024", quality: "high", image_count: 1 } };
    const failed = { ...original, generation_id: "failed-attempt", prompt: "Edited prompt" };
    getGenerationRecipe.mockImplementation(async (id: string) => id === "original" ? original : failed);
    getGenerationRecipeForRequest.mockResolvedValue(failed);
    useLocation.mockReturnValue({ state: { recipeGenerationId: "original", recipeMode: "edit" } });
    generateImage.mockRejectedValueOnce(new Error("Provider rejected request"));
    render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByDisplayValue("Original prompt"), { target: { value: "Edited prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry failed generation" }));
    await waitFor(() => expect(generateImage).toHaveBeenCalledTimes(2));
    expect(generateImage.mock.calls[1][0]).toMatchObject({ prompt: "Edited prompt", sourceGenerationId: "failed-attempt" });
  });

  it.each(["queued", "running", "completed", "cancelled"])(
    "reconnects to a %s job when the original IPC reply was lost",
    async (status) => {
      getGenerationRecipeForRequest.mockResolvedValue({ generation_id: "saved-attempt" });
      listGenerationJobs.mockResolvedValue({
        items: [{ status, request: { conversation_id: "conversation-1", project_id: "project-1" } }],
      });
      generateImage.mockRejectedValueOnce(new Error("IPC reply lost"));
      render(<GeneratePage />, { wrapper: TestWrapper });
      fireEvent.change(await screen.findByPlaceholderText("Describe the image you want to generate..."), {
        target: { value: "Only one provider request" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));
      const retry = await screen.findByRole("button", { name: "Retry failed generation" });
      const reads = getConversationGenerations.mock.calls.length;
      fireEvent.click(retry);
      await waitFor(() => expect(getConversationGenerations.mock.calls.length).toBeGreaterThan(reads));
      expect(listGenerationJobs).toHaveBeenCalledWith({ generation_id: "saved-attempt", limit: 1 });
      expect(getGenerationRecipe).not.toHaveBeenCalled();
      expect(generateImage).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps the duplicate-charge warning when an uncertain in-memory attempt has a persisted recipe", async () => {
    const failed = { version: 1, generation_id: "failed-network", provenance: "job", prompt: "Uncertain prompt", model: "gpt-image-2", request_kind: "generate", provider_profile_id: "saved-profile", source_image_paths: [], warnings: [], options: { size: "1024x1024", quality: "high", image_count: 1 } };
    getGenerationRecipeForRequest.mockResolvedValue(failed);
    getGenerationRecipe.mockResolvedValue(failed);
    generateImage.mockRejectedValueOnce({ kind: "Network", detail: { message: "connection lost" } });
    render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByPlaceholderText("Describe the image you want to generate..."), { target: { value: "Uncertain prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry failed generation" }));
    expect(await screen.findByText("recipe.warnings.provider_outcome_unknown")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "recipe.applyToDraft" })).toBeInTheDocument();
    expect(generateImage).toHaveBeenCalledTimes(1);
  });

  it("does not bypass a failed persisted-retry lookup", async () => {
    getGenerationRecipeForRequest.mockRejectedValue(new Error("Database unavailable"));
    generateImage.mockRejectedValueOnce(new Error("Provider rejected request"));
    render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByPlaceholderText("Describe the image you want to generate..."), { target: { value: "Retry safely" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry failed generation" }));
    await screen.findByRole("alert");
    expect(generateImage).toHaveBeenCalledTimes(1);
  });

  it.each([{ warnings: [] }, { warnings: ["endpoint_changed"] }])("keeps recipe identity and review gates when accepting a prompt-agent draft (%j)", async ({ warnings }) => {
    sessionStorage.setItem("astro:provider-settings-draft:v1", JSON.stringify({
      request: { prompt: "Refine recipe", model: "gpt-image-2", providerProfileId: "saved-profile", sourceGenerationId: "saved-source", providerOverrideConfirmed: true, size: "1024x1024", quality: "high", background: "auto", outputFormat: "png", moderation: "auto", inputFidelity: "high", imageCount: 1, editSources: [] },
      recipeWarnings: warnings, composerMode: "deep-thinking", editingPromptMessageId: null,
      promptAgentSessionId: "agent-session-1", selectedPromptAgentConfigId: "llm-a",
      promptAgentMessages: [{ id: "draft", session_id: "agent-session-1", role: "assistant", content: "Ready", draft_prompt: "Final prompt", ready_to_generate: true, selected_skill_ids: [], suggested_params: {}, created_at: "2026-11-13" }],
    }));
    render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.click(await screen.findByRole("button", { name: "Accept and generate" }));
    if (warnings.length) {
      await act(async () => {});
      expect(generateImage).not.toHaveBeenCalled();
      expect(acceptPromptAgentDraft).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(generateImage).toHaveBeenCalledWith(expect.objectContaining({ providerProfileId: "saved-profile", sourceGenerationId: "saved-source", providerOverrideConfirmed: true })));
    }
  });

  it("does not clear a newly loaded recipe when an earlier generation completes", async () => {
    const pending = createDeferred<{ generation_id: string; conversation_id: string; images: [] }>();
    generateImage.mockReturnValueOnce(pending.promise);
    const view = render(<GeneratePage />, { wrapper: TestWrapper });
    fireEvent.change(await screen.findByPlaceholderText("Describe the image you want to generate..."), { target: { value: "In-flight prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(generateImage).toHaveBeenCalledTimes(1));
    getGenerationRecipe.mockResolvedValue({ version: 1, generation_id: "next", provenance: "job", prompt: "Next recipe draft", model: "gpt-image-2", request_kind: "generate", provider_profile_id: "saved-profile", source_image_paths: [], warnings: [], options: { size: "1024x1024", quality: "high", image_count: 1 } });
    useLocation.mockReturnValue({ state: { recipeGenerationId: "next", recipeMode: "edit" } });
    view.rerender(<GeneratePage />);
    fireEvent.click(await screen.findByRole("button", { name: "recipe.reviewParameters" }));
    await screen.findByDisplayValue("Next recipe draft");
    await act(async () => pending.resolve({ generation_id: "completed", conversation_id: "conversation-1", images: [] }));
    expect(screen.getByDisplayValue("Next recipe draft")).toBeInTheDocument();
  });

  it("requires an explicit replacement when the recipe provider was deleted", async () => {
    getGenerationRecipe.mockResolvedValue({version:1,generation_id:"saved",provenance:"job",prompt:"Keep deleted provider draft",model:"gpt-image-2",request_kind:"generate",provider_profile_id:"deleted-profile",source_image_paths:[],warnings:[],options:{size:"1024x1024",quality:"high",image_count:1}});
    useLocation.mockReturnValue({state:{recipeGenerationId:"saved",recipeMode:"edit"}});
    render(<GeneratePage/>,{wrapper:TestWrapper});
    await screen.findByDisplayValue("Keep deleted provider draft");
    fireEvent.click(await screen.findByRole("button",{name:"recipe.retrySettings"}));
    const picker=await screen.findByLabelText("recipe.providerLabel");
    expect(generateImage).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Keep deleted provider draft")).toBeInTheDocument();
    await waitFor(()=>expect(picker).toHaveValue("saved-profile"));
    fireEvent.change(picker,{target:{value:"another"}});
    fireEvent.click(screen.getByRole("button",{name:"recipe.applyToDraft"}));
    expect(screen.queryByRole("button",{name:"generate.configureProvider"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(generateImage).toHaveBeenCalledWith(expect.objectContaining({providerProfileId:"another",providerOverrideConfirmed:true,sourceGenerationId:"saved",prompt:"Keep deleted provider draft"})));
  });

  beforeEach(() => {
    activeProjectId = "project-1";
    queryClient.clear();
    sessionStorage.clear();
    navigate.mockReset();
    getModelProviderProfiles.mockReset();
    getModelProviderProfiles.mockResolvedValue({active_provider_id:"saved-profile",profiles:[{id:"saved-profile",name:"Saved",api_key:"",api_key_configured:true,endpoint_settings:{mode:"base_url",base_url:"https://example.test/v1",generation_url:"",edit_url:""}},{id:"another",name:"Another",api_key:"",api_key_configured:true,endpoint_settings:{mode:"base_url",base_url:"https://example.test/v1",generation_url:"",edit_url:""}}]});
    getConversationGenerations.mockReset();
    getImageModel.mockReset();
    getGenerationRecipe.mockReset();
    getGenerationRecipeForRequest.mockReset();
    getGenerationRecipeForRequest.mockResolvedValue(null);
    listGenerationJobs.mockReset().mockResolvedValue({ items: [{ status: "failed" }] });
    listRecipeProviders.mockResolvedValue([
      { id: "saved-profile", name: "Saved Provider" },
      { id: "another", name: "Another Provider" },
    ]);
    saveImageModel.mockReset();
    generateImage.mockReset();
    editImage.mockReset();
    pickSourceImages.mockReset();
    onGenerationJob.mockReset();
    onGenerationComplete.mockReset().mockResolvedValue(vi.fn());
    onGenerationFailed.mockReset();
    createPromptFavorite.mockReset();
    createPromptFavorite.mockImplementation(async (prompt: string) => ({
      id: `fav-${crypto.randomUUID()}`,
      prompt,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    getPromptFavorites.mockReset();
    getLlmConfigs.mockReset();
    optimizePrompt.mockReset();
    startPromptAgentSession.mockReset();
    sendPromptAgentMessage.mockReset();
    acceptPromptAgentDraft.mockReset();
    cancelPromptAgentSession.mockReset();
    getPromptAgentSession.mockReset();
    deletePromptFavorite.mockReset();
    consumePendingPrompt.mockReset();
    useLocation.mockReset();
    useLocation.mockReturnValue({ state: null });
    activeConversationId = "conversation-1";

    getConversationGenerations.mockResolvedValue([
      {
        generation: {
          id: "generation-1",
          prompt: "A dramatic mountain temple at sunrise",
          created_at: "2026-04-26T00:00:00Z",
          status: "completed",
          source_image_paths: [],
        },
        images: [
          {
            id: "image-1",
            generation_id: "generation-1",
            file_path: "/tmp/source.png",
            thumbnail_path: "/tmp/source-thumb.png",
          },
        ],
      },
    ]);
    getImageModel.mockResolvedValue("gpt-image-2");
    getPromptFavorites.mockResolvedValue([]);
    getLlmConfigs.mockResolvedValue([]);
    optimizePrompt.mockResolvedValue(
      "A cinematic moonlit observatory with refined lighting.",
    );
    startPromptAgentSession.mockResolvedValue({
      session: {
        id: "agent-session-1",
        status: "active",
        original_prompt: "A prompt",
        draft_prompt: null,
        accepted_prompt: null,
        selected_skill_ids: [],
        suggested_params: {},
        created_at: "2026-05-16T00:00:00Z",
        updated_at: "2026-05-16T00:00:00Z",
      },
      messages: [],
    });
    sendPromptAgentMessage.mockResolvedValue({
      session: {
        id: "agent-session-1",
        status: "active",
        original_prompt: "A prompt",
        draft_prompt: null,
        accepted_prompt: null,
        selected_skill_ids: [],
        suggested_params: {},
        created_at: "2026-05-16T00:00:00Z",
        updated_at: "2026-05-16T00:00:00Z",
      },
      messages: [],
    });
    acceptPromptAgentDraft.mockResolvedValue({
      id: "agent-session-1",
      status: "accepted",
      original_prompt: "A prompt",
      draft_prompt: "Final prompt",
      accepted_prompt: "Final prompt",
      selected_skill_ids: [],
      suggested_params: {},
      created_at: "2026-05-16T00:00:00Z",
      updated_at: "2026-05-16T00:00:00Z",
    });
    cancelPromptAgentSession.mockResolvedValue({});
    getPromptAgentSession.mockResolvedValue({ session: {}, messages: [] });
    createPromptFavorite.mockImplementation(async (prompt: string) => ({
      id: "favorite-1",
      prompt,
      created_at: "2026-04-28T00:00:00Z",
      updated_at: "2026-04-28T00:00:00Z",
    }));
    deletePromptFavorite.mockResolvedValue(undefined);
    saveImageModel.mockResolvedValue(undefined);
    generateImage.mockResolvedValue({
      generation_id: "generation-new",
      conversation_id: "conversation-1",
      images: [],
    });
    editImage.mockResolvedValue({
      generation_id: "generation-edit",
      conversation_id: "conversation-1",
      images: [],
    });
    pickSourceImages.mockResolvedValue([]);
    onGenerationJob.mockResolvedValue(vi.fn());
    onGenerationFailed.mockResolvedValue(vi.fn());
    consumePendingPrompt.mockReturnValue(null);
  });

  it("hydrates a saved edit atomically and preserves overlays despite a late preferred-model response", async () => {
    let resolveModel!: (model: string) => void;
    getImageModel.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveModel = resolve;
      }),
    );
    getGenerationRecipe.mockResolvedValue({
      version: 1,
      generation_id: "saved",
      provenance: "job",
      prompt: "Keep recipe settings",
      model: "gpt-image-2.6-flare",
      request_kind: "edit",
      provider_profile_id: "saved-profile",
      source_image_paths: ["/tmp/ref.png"],
      warnings: [],
      options: {
        size: "auto",
        quality: "high",
        background: "opaque",
        output_format: "webp",
        output_compression: 73,
        moderation: "auto",
        input_fidelity: "high",
        image_count: 1,
        advanced_options: {
          markupPath: "/tmp/overlay.png",
          complexity: "high",
        },
      },
    });
    useLocation.mockReturnValue({
      state: { recipeGenerationId: "saved", recipeMode: "edit" },
    });
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() =>
      expect(
        screen.getByDisplayValue("Keep recipe settings"),
      ).toBeInTheDocument(),
    );
    await act(async () => resolveModel("gpt-image-2"));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "gpt-image-2.6-flare",
          providerProfileId: "saved-profile",
          sourceGenerationId: "saved",
          outputCompression: 73,
          sourceImagePaths: ["/tmp/ref.png"],
          advancedOptions: {
            markupPath: "/tmp/overlay.png",
            complexity: "high",
          },
        }),
      ),
    );
    expect(saveImageModel).not.toHaveBeenCalled();
  });

  it("does not directly generate a recipe with a changed provider endpoint", async () => {
    getGenerationRecipe.mockResolvedValue({
      version: 1,
      generation_id: "saved",
      provenance: "job",
      prompt: "Recipe",
      model: "gpt-image-2",
      request_kind: "generate",
      source_image_paths: [],
      warnings: ["endpoint_changed"],
      options: {},
    });
    useLocation.mockReturnValue({
      state: { recipeGenerationId: "saved", recipeMode: "generate" },
    });
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() =>
      expect(getGenerationRecipe).toHaveBeenCalledWith("saved"),
    );
    expect(generateImage).not.toHaveBeenCalled();
    expect(editImage).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByLabelText("recipe.providerLabel")).toHaveValue(
        "saved-profile",
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "recipe.applyToDraft" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          providerProfileId: "saved-profile",
          providerOverrideConfirmed: true,
          sourceGenerationId: "saved",
        }),
      ),
    );
  });

  it("keeps the saved provider when resetting unsupported recipe parameters", async () => {
    getGenerationRecipe.mockResolvedValue({
      version: 1,
      generation_id: "saved",
      provenance: "job",
      prompt: "Saved prompt",
      model: "gpt-image-2",
      provider_profile_id: "saved-profile",
      request_kind: "generate",
      source_image_paths: [],
      warnings: ["invalid_parameters"],
      options: {},
    });
    useLocation.mockReturnValue({
      state: { recipeGenerationId: "saved", recipeMode: "edit" },
    });
    render(<GeneratePage />, { wrapper: TestWrapper });
    expect(await screen.findByText("recipe.resetParameters")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "recipe.applyToDraft" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          providerProfileId: "saved-profile",
          sourceGenerationId: "saved",
        }),
      ),
    );
  });

  it("requires acknowledgement of possible duplicate charges before regenerating an unknown outcome", async () => {
    getGenerationRecipe.mockResolvedValue({
      version: 1,
      generation_id: "unknown",
      provenance: "job",
      prompt: "Saved prompt",
      model: "gpt-image-2",
      provider_profile_id: "saved-profile",
      request_kind: "generate",
      source_image_paths: [],
      warnings: ["provider_outcome_unknown"],
      options: {},
    });
    useLocation.mockReturnValue({
      state: { recipeGenerationId: "unknown", recipeMode: "generate" },
    });
    render(<GeneratePage />, { wrapper: TestWrapper });
    expect(await screen.findByText("recipe.warnings.provider_outcome_unknown")).toBeInTheDocument();
    expect(generateImage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "recipe.applyToDraft" }));
    expect(generateImage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(generateImage).toHaveBeenCalledTimes(1));
  });

  it("requires confirmation before replacing an existing composer draft", async () => {
    const { rerender } = render(<GeneratePage />, { wrapper: TestWrapper });
    await screen.findByLabelText("Model");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "Unsaved prompt" } },
    );
    getGenerationRecipe.mockResolvedValue({
      version: 1,
      generation_id: "saved",
      provenance: "job",
      prompt: "Saved prompt",
      model: "gpt-image-2",
      request_kind: "generate",
      source_image_paths: [],
      warnings: [],
      options: {},
    });
    useLocation.mockReturnValue({
      state: { recipeGenerationId: "saved", recipeMode: "edit" },
    });
    rerender(<GeneratePage />);
    await screen.findByRole("dialog");
    expect(screen.getByDisplayValue("Unsaved prompt")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "recipe.reviewParameters" }),
    );
    expect(screen.getByDisplayValue("Saved prompt")).toBeInTheDocument();
  });

  it("offers only configured models in the traditional composer", async () => {
    const state = await getModelProviderProfiles("gpt-image-2");
    getModelProviderProfiles.mockImplementation(async model =>
      model === "gpt-image-2" ? state : { active_provider_id: "missing", profiles: [] });
    render(<GeneratePage />, { wrapper: TestWrapper });
    const picker = await screen.findByLabelText("Model");
    await waitFor(() => expect(picker).toBeEnabled());
    fireEvent.click(picker);
    const options = await screen.findAllByRole("option", { name: getImageModelCatalogEntry("gpt-image-2").i18nKey });
    expect(options).toHaveLength(1);
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(1);
  });

  it("submits the pixel size selected in the composer", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.click(screen.getByRole("button", {name:"Size"}));
    fireEvent.change(screen.getByRole("textbox",{name:"sidebar.search"}),{target:{value:"1536"}});
    fireEvent.click(screen.getByRole("option",{name:"1536x1024"}));
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A quiet moonlit observatory" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "gpt-image-2",
          prompt: "A quiet moonlit observatory",
        }),
      );
    });
    expect(generateImage.mock.calls[0][0]).toHaveProperty("size", "1536x1024");
  });

  it("loads a sent prompt back into the composer when editing", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit prompt" }));

    expect(
      screen.getByDisplayValue("A dramatic mountain temple at sunrise"),
    ).toBeInTheDocument();
    expect(screen.getByText("Editing previous prompt")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancel edit" }),
    ).toBeInTheDocument();
  });

  it("keeps the prompt optimize button visible when no LLM config is enabled", async () => {
    getLlmConfigs.mockResolvedValue([]);

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A quiet moonlit observatory" } },
    );

    const optimizeButton = screen.getByRole("button", { name: "Optimize" });
    expect(optimizeButton).toBeInTheDocument();
    expect(optimizeButton).not.toBeDisabled();
    fireEvent.click(optimizeButton);

    expect(
      screen.getByText(
        "Enable a text or multimodal LLM in Settings before optimizing prompts.",
      ),
    ).toBeInTheDocument();
  });

  it("optimizes text prompts with an enabled multimodal LLM config", async () => {
    getLlmConfigs.mockResolvedValue([
      {
        id: "vision-helper",
        name: "Vision Helper",
        protocol: "openai",
        model: "gpt-4o",
        api_key: "sk-vision",
        base_url: "https://api.openai.com/v1",
        capability: "multimodal",
        enabled: true,
      },
    ]);

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A quiet moonlit observatory" } },
    );

    const optimizeButton = screen.getByRole("button", { name: "Optimize" });
    expect(optimizeButton).not.toBeDisabled();
    fireEvent.click(optimizeButton);

    await waitFor(() => {
      expect(optimizePrompt).toHaveBeenCalledWith(
        "A quiet moonlit observatory",
        "vision-helper",
        undefined,
      );
    });
  });

  it("uses prompt agent instead of direct generation in deep thinking mode", async () => {
    getLlmConfigs.mockResolvedValue([
      {
        id: "llm-a",
        name: "Prompt Director",
        protocol: "openai",
        model: "gpt-4.1",
        api_key: "sk-test",
        base_url: "",
        capability: "text",
        enabled: true,
      },
    ]);
    startPromptAgentSession.mockResolvedValueOnce({
      session: {
        id: "agent-session-1",
        status: "active",
        original_prompt: "Design a floating tea house",
        draft_prompt: "A floating tea house above a misty lake",
        accepted_prompt: null,
        selected_skill_ids: ["composition"],
        suggested_params: {},
        created_at: "2026-05-16T00:00:00Z",
        updated_at: "2026-05-16T00:00:00Z",
      },
      messages: [],
    });

    render(<GeneratePage />, { wrapper: TestWrapper });

    fireEvent.click(
      await screen.findByRole("button", { name: "Deep thinking" }),
    );
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "Design a floating tea house" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => expect(startPromptAgentSession).toHaveBeenCalled());
    expect(startPromptAgentSession.mock.calls[0][0]).toEqual({
      prompt: "Design a floating tea house",
      configId: "llm-a",
      conversationId: "conversation-1",
      projectId: "project-1",
      sourceImagePaths: [],
      visualSourceImagePaths: [],
      textOnly: false,
    });
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("prefills the composer with a pending prompt when arriving from prompt extraction", async () => {
    consumePendingPrompt.mockReturnValue("cinematic portrait");

    render(<GeneratePage />, { wrapper: TestWrapper });

    expect(
      await screen.findByDisplayValue("cinematic portrait"),
    ).toBeInTheDocument();
  });

  it("prefills the composer from navigation state when arriving from prompt extraction", async () => {
    useLocation.mockReturnValue({
      state: {
        pendingPrompt: "stateful cinematic portrait",
        activateConversationId: "conversation-new-1",
      },
    });
    consumePendingPrompt.mockReturnValue(null);

    render(<GeneratePage />, { wrapper: TestWrapper });

    expect(
      await screen.findByDisplayValue("stateful cinematic portrait"),
    ).toBeInTheDocument();
  });

  it("saves a sent prompt as a prompt favorite from the message actions", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.click(screen.getByRole("button", { name: "Favorite prompt" }));

    await waitFor(() => {
      expect(createPromptFavorite).toHaveBeenCalledWith(
        "A dramatic mountain temple at sunrise",
      );
    });
    expect(
      screen.getByRole("button", { name: "Remove prompt favorite" }),
    ).toBeInTheDocument();
  });

  it("hides GPT Image 2 moderation while submitting selected visible generation parameters", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A luminous glass observatory" } },
    );
    chooseParameter("Background", "transparent");
    chooseParameter("Format", "webp");
    expect(screen.queryByLabelText("Moderation")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Compression")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: "A luminous glass observatory",
          background: "transparent",
          outputFormat: "webp",
        }),
      );
    });
    expect(generateImage.mock.calls[0][0]).not.toHaveProperty("moderation");
    expect(generateImage.mock.calls[0][0]).not.toHaveProperty(
      "outputCompression",
    );
  });

  it("uses the selected UI model for the next generate request even while model persistence is still in flight", async () => {
    const saveModelDeferred = createDeferred<void>();
    saveImageModel.mockReturnValue(saveModelDeferred.promise);

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    await chooseModel("nano-banana");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A neon paper crane" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "nano-banana",
          prompt: "A neon paper crane",
        }),
      );
    });
  });

  it("keeps the returned generated image visible when conversation reload data is stale", async () => {
    generateImage.mockResolvedValue({
      generation_id: "generation-new",
      conversation_id: "conversation-1",
      images: [
        {
          id: "image-new",
          generation_id: "generation-new",
          file_path: "/tmp/generated-nano-banana.png",
          thumbnail_path: "/tmp/generated-nano-banana-thumb.png",
        },
      ],
    });

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    await chooseModel("nano-banana");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A luminous banana nebula" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "nano-banana",
          prompt: "A luminous banana nebula",
        }),
      );
    });
    await waitFor(() => {
      expect(
        screen.getByText("/tmp/generated-nano-banana.png"),
      ).toBeInTheDocument();
    });
  });

  it("ignores a stale conversation load that resolves after the active conversation changes", async () => {
    const firstLoad = createDeferred<unknown[]>();
    getConversationGenerations
      .mockReturnValueOnce(firstLoad.promise)
      .mockResolvedValueOnce([
        {
          generation: {
            id: "generation-current",
            prompt: "Current conversation prompt",
            created_at: "2026-04-26T00:00:00Z",
            status: "completed",
            source_image_paths: [],
          },
          images: [
            {
              id: "image-current",
              generation_id: "generation-current",
              file_path: "/tmp/current-conversation.png",
              thumbnail_path: "/tmp/current-conversation-thumb.png",
            },
          ],
        },
      ]);

    const { rerender } = render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    activeConversationId = "conversation-2";
    rerender(<GeneratePage />);

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-2");
    });
    expect(
      await screen.findByText("/tmp/current-conversation.png"),
    ).toBeInTheDocument();

    await act(async () => {
      firstLoad.resolve([
        {
          generation: {
            id: "generation-stale",
            prompt: "Stale conversation prompt",
            created_at: "2026-04-26T00:00:00Z",
            status: "completed",
            source_image_paths: [],
          },
          images: [
            {
              id: "image-stale",
              generation_id: "generation-stale",
              file_path: "/tmp/stale-conversation.png",
              thumbnail_path: "/tmp/stale-conversation-thumb.png",
            },
          ],
        },
      ]);
    });

    expect(
      screen.getByText("/tmp/current-conversation.png"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("/tmp/stale-conversation.png"),
    ).not.toBeInTheDocument();
  });

  it("reloads the active conversation when a generation completion event arrives", async () => {
    let completeHandler:
      ((data: { generation_id: string; conversation_id: string; status: string }) => void) | undefined;
    onGenerationJob.mockImplementation((handler) => {
      completeHandler = handler;
      return Promise.resolve(vi.fn());
    });
    getConversationGenerations.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        generation: {
          id: "generation-event",
          prompt: "A completed event image",
          created_at: "2026-04-26T00:00:00Z",
          status: "completed",
          source_image_paths: [],
        },
        images: [
          {
            id: "image-event",
            generation_id: "generation-event",
            file_path: "/tmp/event-generated.png",
            thumbnail_path: "/tmp/event-generated-thumb.png",
          },
        ],
      },
    ]);

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(onGenerationJob).toHaveBeenCalled();
    });

    completeHandler?.({ generation_id: "other", conversation_id: "other", status: "completed" });
    expect(getConversationGenerations).toHaveBeenCalledTimes(1);
    completeHandler?.({
      conversation_id: "conversation-1",
      generation_id: "generation-event",
      status: "completed",
    });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByText("/tmp/event-generated.png")).toBeInTheDocument();
  });

  it("updates a failed legacy generation after local recovery without a job event", async () => {
    const generation = {
      id: "legacy-recovery", prompt: "Recovered locally", status: "failed",
      created_at: "2026-04-26T00:00:00Z", source_image_paths: [],
    };
    getConversationGenerations
      .mockResolvedValueOnce([{ generation, images: [] }])
      .mockResolvedValueOnce([{ generation: { ...generation, status: "completed" }, images: [{
        id: "recovered", generation_id: generation.id, file_path: "/tmp/legacy-recovered.png",
        thumbnail_path: "/tmp/legacy-recovered.png",
      }] }]);
    render(<GeneratePage />, { wrapper: TestWrapper });
    await screen.findByRole("button", { name: "Retry failed generation" });
    const complete = onGenerationComplete.mock.calls[0]?.[0];
    expect(complete).toBeTypeOf("function");
    await act(async () => complete({ generation_id: generation.id, status: "completed", job_id: "modern" }));
    expect(getConversationGenerations).toHaveBeenCalledTimes(1);
    await act(async () => complete({ generation_id: generation.id, status: "completed" }));
    expect(await screen.findByText("/tmp/legacy-recovered.png")).toBeInTheDocument();
  });

  it("resets parameters to selected model defaults and hides unsupported controls when switching models", async () => {
    pickSourceImages.mockResolvedValue(["/tmp/source-edit.png"]);
    const { getImageModelCatalogEntry } = await import("../lib/modelCatalog");
    const geminiEntry = getImageModelCatalogEntry("nano-banana");

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    expect(screen.getByLabelText("Size")).toBeInTheDocument();
    chooseParameter("Quality", "high");
    chooseParameter("Background", "transparent");
    chooseParameter("Format", "webp");
    expect(screen.queryByLabelText("Moderation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Upload Source" }));

    await waitFor(() => {
      expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    });

    expect(screen.queryByLabelText("Input fidelity")).not.toBeInTheDocument();
    await chooseModel("nano-banana");

    await waitFor(() => {
      expect(saveImageModel).toHaveBeenCalledWith("nano-banana");
    });

    expect(screen.queryByLabelText("Size")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Count")).toBeDisabled();
    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Background")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Format")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Moderation")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Input fidelity")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload Source" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
      { target: { value: "A polished chrome crane" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: "A polished chrome crane",
          model: "nano-banana",
          sourceImagePaths: ["/tmp/source-edit.png"],
          imageCount: geminiEntry.parameterDefaults.imageCount,
        }),
      );
    });
    expect(editImage.mock.calls[0][0]).toHaveProperty(
      "size",
      geminiEntry.parameterDefaults.size,
    );
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("quality");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("background");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("outputFormat");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("moderation");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("inputFidelity");
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("reconciles invalid draft state when late hydration switches to a narrower Gemini model", async () => {
    const initialModelDeferred = createDeferred<"nano-banana">();
    getImageModel.mockReturnValue(initialModelDeferred.promise);
    pickSourceImages.mockResolvedValue(["/tmp/hydration-source.png"]);

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    expect(screen.getByLabelText("Size")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Upload Source" }));

    await waitFor(() => {
      expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    });
    chooseParameter("Quality", "high");
    chooseParameter("Background", "transparent");
    fireEvent.change(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
      { target: { value: "Turn it into etched silver" } },
    );

    initialModelDeferred.resolve("nano-banana");

    await waitFor(() => {
      expect(getImageModel).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(screen.getByLabelText("Model")).toHaveTextContent(getImageModelCatalogEntry("nano-banana").i18nKey);
    });
    expect(
      screen.getByRole("button", { name: "Upload Source" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByDisplayValue("Turn it into etched silver"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "nano-banana",
          prompt: "Turn it into etched silver",
          imageCount: 1,
          sourceImagePaths: ["/tmp/hydration-source.png"],
        }),
      );
    });
    expect(editImage.mock.calls[0][0]).toHaveProperty("size", "1024x1024");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("quality");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("background");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("outputFormat");
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("moderation");
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("keeps picked edit sources when source picking resolves after hydration switches to Gemini", async () => {
    const initialModelDeferred = createDeferred<"nano-banana">();
    const pickedSourcesDeferred = createDeferred<string[]>();
    getImageModel.mockReturnValue(initialModelDeferred.promise);
    pickSourceImages.mockReturnValue(pickedSourcesDeferred.promise);

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.click(screen.getByRole("button", { name: "Upload Source" }));

    initialModelDeferred.resolve("nano-banana");
    pickedSourcesDeferred.resolve(["/tmp/picked-after-hydration.png"]);

    await waitFor(() => {
      expect(screen.getByLabelText("Model")).toHaveTextContent(getImageModelCatalogEntry("nano-banana").i18nKey);
    });

    await waitFor(() => {
      expect(pickSourceImages).toHaveBeenCalled();
    });

    expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
      { target: { value: "A brushed steel heron" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "nano-banana",
          prompt: "A brushed steel heron",
          sourceImagePaths: ["/tmp/picked-after-hydration.png"],
        }),
      );
    });
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("uses image-to-edit entry points under a Gemini model", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    await chooseModel("nano-banana");
    fireEvent.click(screen.getByRole("button", { name: "Edit image" }));

    expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
      { target: { value: "A paper lantern koi" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "nano-banana",
          prompt: "A paper lantern koi",
          sourceImagePaths: ["/tmp/source.png"],
        }),
      );
    });
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("prevents transparent backgrounds with jpeg output", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    chooseParameter("Background", "transparent");
    fireEvent.click(screen.getByRole("button",{name:"Format",hidden:true}));
    expect(screen.getByRole("option", { name: "JPEG" })).toBeDisabled();

    chooseParameter("Background", "auto");
    chooseParameter("Format", "jpeg");
    fireEvent.click(screen.getByRole("button",{name:"Background",hidden:true}));
    expect(screen.getByRole("option", { name: "Transparent" })).toBeDisabled();
  });

  it("keeps common generation parameters in a wrapping composer row", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    expect(
      screen.getByRole("toolbar", { name: "Generation parameters" }),
    ).toHaveClass("w-full");
    expect(
      screen.getByRole("toolbar", { name: "Generation parameters" }),
    ).not.toHaveClass("overflow-x-auto");
    expect(screen.getByTestId("generation-parameter-row")).toHaveClass(
      "composer-output-choices",
    );
    expect(screen.getByTestId("generation-parameter-row")).not.toHaveClass(
      "w-max",
    );
  });

  it("uses the Studio OS command surface for generation controls", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    const toolbar = screen.getByRole("toolbar", {
      name: "Generation parameters",
    });
    const promptInput = screen.getByPlaceholderText(
      "Describe the image you want to generate...",
    );
    const commandSurface = promptInput.closest(
      "[data-testid='generation-command-surface']",
    );

    expect(commandSurface).toContainElement(
      toolbar,
    );
    expect(commandSurface).toContainElement(screen.getByLabelText("Model"));
    expect(promptInput).toHaveClass("studio-input");
  });

  it("presents the composer as a command dock with a compact parameter rail", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    const toolbar = screen.getByRole("toolbar", {
      name: "Generation parameters",
    });
    const commandSurface = screen
      .getByPlaceholderText("Describe the image you want to generate...")
      .closest("[data-testid='generation-command-surface']");

    expect(toolbar).toHaveAttribute("data-variant", "composer");
    expect(commandSurface).toContainElement(
      toolbar,
    );
  });

  it("lets the generate surface stretch across the available main panel", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    const toolbar = screen.getByRole("toolbar", {
      name: "Generation parameters",
    });
    const feedSurface = screen
      .getByRole("button", { name: "Edit prompt" })
      .closest("[data-testid='generation-feed']");
    const composerSurface = screen.getByPlaceholderText(
      "Describe the image you want to generate...",
    ).parentElement?.parentElement;

    expect(toolbar).toHaveClass("w-full");
    expect(toolbar.className).not.toContain("max-w-[900px]");
    expect(feedSurface).toHaveClass("w-full");
    expect(feedSurface?.className).not.toContain("max-w-[900px]");
    expect(composerSurface).toHaveClass("w-full");
    expect(composerSurface?.className).not.toContain("max-w-[900px]");
  });

  it("keeps the chat feed in a shrinkable internal scroll area", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    const feedSurface = screen
      .getByRole("button", { name: "Edit prompt" })
      .closest("[data-testid='generation-feed']");
    const scrollContainer = feedSurface?.parentElement;

    expect(scrollContainer).toHaveClass("flex-1", "min-h-0", "overflow-y-auto");
  });

  it("hides GPT Image 2 input fidelity while submitting selected source images", async () => {
    pickSourceImages.mockResolvedValue(["/tmp/source-edit.png"]);

    render(<GeneratePage />, { wrapper: TestWrapper });

    await waitFor(() => {
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1");
    });

    fireEvent.click(screen.getByRole("button", { name: "Upload Source" }));

    await waitFor(() => {
      expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    });

    expect(screen.queryByLabelText("Input fidelity")).not.toBeInTheDocument();
    fireEvent.change(
      screen.getByPlaceholderText(
        "Describe how you want to edit these source images...",
      ),
      { target: { value: "Make the source image look like a lithograph" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(editImage).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: "Make the source image look like a lithograph",
          sourceImagePaths: ["/tmp/source-edit.png"],
        }),
      );
    });
    expect(editImage.mock.calls[0][0]).not.toHaveProperty("inputFidelity");
  });

  it("submits latest-model quality and Nano Banana resolution controls", async () => {
    generateImage
      .mockResolvedValueOnce({
        generation_id: "generation-flare",
        conversation_id: "conversation-1",
        images: [],
      })
      .mockResolvedValueOnce({
        generation_id: "generation-banana",
        conversation_id: "conversation-1",
        images: [],
      });
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() =>
      expect(getConversationGenerations).toHaveBeenCalledWith("conversation-1"),
    );
    await chooseModel("gpt-image-2.5-flare");
    chooseParameter("Quality", "max");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A lighthouse" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "gpt-image-2.5-flare",
          quality: "max",
        }),
      ),
    );
    await chooseModel("gemini-nano-banana-2.1");
    expect(screen.queryByLabelText("Quality")).toBeNull();
    chooseParameter("Resolution", "2K");
    chooseParameter("Aspect ratio", "16:9");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "An ocean" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "gemini-nano-banana-2.1",
          resolution: "2K",
          aspectRatio: "16:9",
        }),
      ),
    );
  });
  it("submits Nano Banana 3 from the normal composer with basic image settings", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() => expect(getImageModel).toHaveBeenCalled());
    await chooseModel("gemini-nano-banana-3");
    expect(screen.queryByLabelText("Quality")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("generate.advanced.stream")).not.toBeInTheDocument();
    chooseParameter("Resolution", "2K");
    chooseParameter("Aspect ratio", "16:9");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A lighthouse at dusk" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(generateImage).toHaveBeenCalledWith(expect.objectContaining({
        model: "gemini-nano-banana-3",
        prompt: "A lighthouse at dusk",
        aspectRatio: "16:9",
        resolution: "2K",
        outputFormat: "png",
      })),
    );
    expect(generateImage.mock.calls[0][0]).not.toHaveProperty("advancedOptions");
  });

  it("only shows Nano Banana ratio and resolution combinations that Astro can save", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() => expect(getImageModel).toHaveBeenCalled());
    const options = (name: string) => {
      fireEvent.click(screen.getByRole("button", { name }));
      const values = within(screen.getByRole("listbox")).getAllByRole("option").map(option => option.getAttribute("value"));
      fireEvent.keyDown(document, { key: "Escape" });
      return values;
    };
    await chooseModel("gemini-nano-banana-3");
    expect(options("Resolution")).toEqual(["1K", "2K", "4K"]);
    chooseParameter("Aspect ratio", "16:9");
    chooseParameter("Resolution", "4K");
    expect(options("Aspect ratio")).not.toContain("8:1");
    expect(options("Aspect ratio")).toContain("9:16");
    await chooseModel("gemini-nano-banana-2.1");
    chooseParameter("Aspect ratio", "16:9");
    expect(options("Resolution")).not.toContain("4K");
    chooseParameter("Aspect ratio", "1:1");
    expect(options("Resolution")).toContain("4K");
  });

  it("offers only the selected model's resolutions and locks fixed values after switching", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() => expect(getImageModel).toHaveBeenCalled());
    await chooseModel("gemini-nano-banana-3");
    chooseParameter("Resolution", "2K");
    chooseParameter("Aspect ratio", "8:1");
    await chooseModel("gemini-nano-banana-2.1");
    const res = screen.getByRole("button", { name: "Resolution" });
    expect(res).toHaveTextContent("1K");
    fireEvent.click(res);
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map(option => option.getAttribute("value")))
      .toEqual(["1K", "2K", "4K"]);
    fireEvent.keyDown(document, { key: "Escape" });
    await chooseModel("nano-banana");
    expect(screen.getByRole("button", { name: "Resolution" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resolution" })).toHaveTextContent("1K");
    expect(screen.getByRole("button", { name: "Count" })).toBeDisabled();
    const ratio = screen.getByRole("button", { name: "Aspect ratio" });
    expect(ratio).toHaveTextContent("1:1");
    fireEvent.click(ratio);
    const ratioValues = within(screen.getByRole("listbox")).getAllByRole("option").map(option => option.getAttribute("value"));
    expect(ratioValues).not.toContain("8:1");
    expect(ratioValues).not.toContain("1:2");
  });

  it("limits GPT format and size choices when switching models and output modes", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() => expect(getImageModel).toHaveBeenCalled());
    const formatValues = () => {
      fireEvent.click(screen.getByRole("button", { name: "Format", hidden: true }));
      const values = within(screen.getByRole("listbox")).getAllByRole("option").map(option => option.getAttribute("value"));
      fireEvent.keyDown(document, { key: "Escape" });
      return values;
    };
    await chooseModel("gpt-image-2.6-flare");
    expect(formatValues()).toEqual(expect.arrayContaining(["gif", "svg"]));
    chooseParameter("Format", "gif");
    expect(screen.getByRole("button", { name: "Size" })).toBeDisabled();
    expect(screen.queryByLabelText("generate.advanced.stream")).not.toBeInTheDocument();
    chooseParameter("Format", "svg");
    expect(screen.getByRole("button", { name: "Count" })).toBeDisabled();
    chooseParameter("Format", "jpeg");
    fireEvent.click(screen.getByRole("button", { name: "Background", hidden: true }));
    expect(within(screen.getByRole("listbox")).getAllByRole("option").find(option => option.getAttribute("value") === "transparent")).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    await chooseModel("gpt-image-2.5-sunburst");
    expect(formatValues()).not.toContain("gif");
    fireEvent.click(screen.getByRole("button", { name: "Size" }));
    expect(within(screen.getByRole("listbox")).getByRole("option", { name: /3840x2160.*experimental/i })).toBeEnabled();
    fireEvent.keyDown(document, { key: "Escape" });
    await chooseModel("gpt-image-2");
    expect(formatValues()).toEqual(expect.arrayContaining(["png", "jpeg", "webp"]));
    expect(formatValues()).not.toContain("svg");
    chooseParameter("Format", "webp");
    expect(screen.getByLabelText("generate.advanced.compression")).toBeInTheDocument();
  });

  it("submits 2.6 GIF settings from the composer without stale streaming controls", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() => expect(getImageModel).toHaveBeenCalled());
    await chooseModel("gpt-image-2.6-flare");
    fireEvent.click(screen.getByLabelText("generate.advanced.stream"));
    chooseParameter("Format", "gif");
    fireEvent.change(screen.getByLabelText("generate.advanced.complexity"), {
      target: { value: "low" },
    });
    fireEvent.change(screen.getByLabelText("generate.advanced.frameCount"), {
      target: { value: "12" },
    });
    fireEvent.change(screen.getByLabelText("generate.advanced.frameDuration"), {
      target: { value: "100" },
    });
    chooseParameter("Count", "10");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A looping sunrise" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "gpt-image-2.6-flare",
          outputFormat: "gif",
          size: "auto",
          imageCount: 10,
          advancedOptions: {
            complexity: "low",
            frameCount: 12,
            frameDurationMs: 100,
          },
        }),
      ),
    );
    expect(generateImage.mock.calls[0][0]).not.toHaveProperty(
      "outputCompression",
    );
  });
  it("switches SVG to one output and keeps author controls optional", async () => {
    render(<GeneratePage />, { wrapper: TestWrapper });
    await waitFor(() => expect(getImageModel).toHaveBeenCalled());
    await chooseModel("gpt-image-2.6-sunburst");
    chooseParameter("Count", "4");
    chooseParameter("Format", "svg");
    expect(screen.getByRole("button",{name:"Count"})).toHaveTextContent("1");
    fireEvent.change(
      screen.getByPlaceholderText("Describe the image you want to generate..."),
      { target: { value: "A vector logo" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(generateImage).toHaveBeenCalledWith(
        expect.objectContaining({
          model: "gpt-image-2.6-sunburst",
          outputFormat: "svg",
          imageCount: 1,
        }),
      ),
    );
    expect(generateImage.mock.calls[0][0].advancedOptions).not.toHaveProperty(
      "svg",
    );
  });
  it("follows growing result content only while the user stays at the latest messages", async () => {
    let resize!: () => void;
    const observe = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          resize = () => callback([], this as unknown as ResizeObserver);
        }
        observe = observe;
        disconnect = vi.fn();
      },
    );
    try {
      render(<GeneratePage />, { wrapper: TestWrapper });
      await screen.findByRole("button", { name: "Edit prompt" });
      const content = screen.getByTestId("generation-feed");
      const scroll = content.parentElement!;
      let height = 900;
      Object.defineProperties(scroll, {
        clientHeight: { configurable: true, value: 300 },
        scrollHeight: { configurable: true, get: () => height },
      });
      scroll.scrollTop = 600;
      fireEvent.scroll(scroll);
      await act(async () => {
        height = 1200;
        resize();
      });
      expect(scroll.scrollTop).toBe(1200);
      scroll.scrollTop = 900;
      fireEvent.scroll(scroll);
      await act(async () => {
        height = 1500;
        resize();
      });
      expect(scroll.scrollTop).toBe(1500);
      expect(observe).toHaveBeenCalledWith(content);
      scroll.scrollTop = 100;
      fireEvent.scroll(scroll);
      await act(async () => {
        height = 1800;
        resize();
      });
      expect(scroll.scrollTop).toBe(100);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("sends only the selected visual subset while retaining all editing references", async () => {
    getLlmConfigs.mockResolvedValue([{id:"vision",name:"Vision",capability:"multimodal",enabled:true}]);
    pickSourceImages.mockResolvedValue(["/one.png","/two.png","/three.png","/four.png"]);
    render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Upload Source"}));
    await screen.findByText("Editing 4 source images");
    fireEvent.click(screen.getByRole("button", {name:"Deep thinking"}));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"Preserve the composition"}});
    expect(screen.getByRole("button", {name:"Generate"})).toBeDisabled();
    const checks=screen.getAllByRole("checkbox");
    fireEvent.click(checks[1]);fireEvent.click(checks[3]);
    fireEvent.click(screen.getByRole("button", {name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession.mock.calls[0]?.[0]).toMatchObject({sourceImagePaths:["/one.png","/two.png","/three.png","/four.png"],visualSourceImagePaths:["/two.png","/four.png"],textOnly:false}));
    expect(generateImage).not.toHaveBeenCalled();expect(editImage).not.toHaveBeenCalled();
  });
  it("keeps the draft and references after vision failure and retries without exposing provider errors", async () => {
    getLlmConfigs.mockResolvedValue([{id:"vision",name:"Vision",capability:"multimodal",enabled:true}]);
    pickSourceImages.mockResolvedValue(["/one.png"]);
    startPromptAgentSession.mockRejectedValueOnce({kind:"Validation",detail:{message:"prompt_vision_analysis_failed"}});
    render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Upload Source"}));
    await screen.findByText("Editing 1 source image");
    fireEvent.click(screen.getByRole("button", {name:"Deep thinking"}));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"Keep my reference"}});
    fireEvent.click(screen.getByRole("button", {name:"Generate"}));
    await screen.findByText("promptVision.analysisFailed");
    expect(screen.getByRole("textbox")).toHaveValue("Keep my reference");
    expect(screen.getByText("Editing 1 source image")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", {name:"promptVision.retry"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(2));
    expect(startPromptAgentSession.mock.calls[1][0]).toEqual(startPromptAgentSession.mock.calls[0][0]);
    expect(generateImage).not.toHaveBeenCalled();expect(editImage).not.toHaveBeenCalled();
  });
  it("ignores a late agent reply after the user edits the draft and prevents duplicate turns", async () => {
    getLlmConfigs.mockResolvedValue([{id:"text",name:"Writer",capability:"text",enabled:true}]);
    let resolve!: (value: unknown)=>void;
    startPromptAgentSession.mockReturnValueOnce(new Promise(yes=>{resolve=yes;}));
    render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Deep thinking"}));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"First draft"}});
    const button=screen.getByRole("button", {name:"Generate"});
    act(()=>{fireEvent.click(button);fireEvent.click(button);});
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"A newer draft"}});
    await act(async()=>resolve({session:{id:"stale-session"},messages:[]}));
    expect(screen.getByRole("textbox")).toHaveValue("A newer draft");
    await waitFor(() => expect(screen.getByRole("button", {name:"Generate"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button", {name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(2));
    expect(sendPromptAgentMessage).not.toHaveBeenCalled();
  });

  it("retains the existing agent session when a follow-up fails and safely retries it", async () => {
    getLlmConfigs.mockResolvedValue([{id:"text",name:"Writer",capability:"text",enabled:true}]);
    render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Deep thinking"}));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"First turn"}});
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(screen.getByRole("textbox")).toHaveValue(""));
    sendPromptAgentMessage.mockRejectedValueOnce(new Error("provider secret sk-123"));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"Second turn"}});
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await screen.findByText("promptVision.analysisFailed");
    expect(screen.queryByText(/sk-123/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"promptVision.retry"}));
    await waitFor(()=>expect(sendPromptAgentMessage).toHaveBeenCalledTimes(2));
    expect(sendPromptAgentMessage.mock.calls[1][0]).toMatchObject({sessionId:"agent-session-1",message:"Second turn"});
    expect(startPromptAgentSession).toHaveBeenCalledTimes(1);
  });
  it("ignores an agent reply that arrives after navigating to another conversation", async () => {
    getLlmConfigs.mockResolvedValue([{id:"text",name:"Writer",capability:"text",enabled:true}]);
    let resolve!: (value:unknown)=>void;
    startPromptAgentSession.mockReturnValueOnce(new Promise(yes=>{resolve=yes;}));
    const view=render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Deep thinking"}));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"First conversation draft"}});
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(1));
    activeConversationId="conversation-2";view.rerender(<GeneratePage/>);
    await act(async()=>resolve({session:{id:"old-session"},messages:[]}));
    expect(screen.getByPlaceholderText("Describe the image you want to generate...")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Deep thinking" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Another conversation draft" } });
    await waitFor(()=>expect(screen.getByRole("button",{name:"Generate"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(2));
    expect(startPromptAgentSession.mock.calls[1][0].conversationId).toBe("conversation-2");
    expect(sendPromptAgentMessage).not.toHaveBeenCalled();
  });

  it("starts a separate agent session after switching conversations", async () => {
    getLlmConfigs.mockResolvedValue([{id:"text",name:"Writer",capability:"text",enabled:true}]);
    const view=render(<GeneratePage/>,{wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button",{name:"Deep thinking"}));
    fireEvent.change(screen.getByRole("textbox"),{target:{value:"Old conversation"}});
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(screen.getByRole("textbox")).toHaveValue(""));
    activeConversationId="conversation-new";view.rerender(<GeneratePage/>);
    fireEvent.click(screen.getByRole("button", { name: "Deep thinking" }));
    fireEvent.change(screen.getByPlaceholderText("Describe the image you want to generate..."),{target:{value:"New conversation"}});
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(2));
    expect(sendPromptAgentMessage).not.toHaveBeenCalled();
  });

  it.each(["edit", "navigate"])("does not generate from a deferred accepted draft after %s", async (change) => {
    sessionStorage.setItem("astro:provider-settings-draft:v1",JSON.stringify({request:{prompt:"Existing draft",model:"gpt-image-2",size:"auto",quality:"auto",background:"auto",outputFormat:"png",moderation:"auto",inputFidelity:"high",imageCount:1,editSources:[]},recipeWarnings:[],composerMode:"deep-thinking",editingPromptMessageId:null,promptAgentSessionId:"agent-session-1",selectedPromptAgentConfigId:"text",promptAgentMessages:[{id:"ready",session_id:"agent-session-1",role:"assistant",content:"Ready",draft_prompt:"Accepted draft",ready_to_generate:true,selected_skill_ids:[],suggested_params:{},created_at:"2026-11-13"}]}));
    getLlmConfigs.mockResolvedValue([{id:"text",name:"Writer",capability:"text",enabled:true}]);
    let resolve!:(value:unknown)=>void;
    acceptPromptAgentDraft.mockReturnValueOnce(new Promise(yes=>{resolve=yes;}));
    const view=render(<GeneratePage/>,{wrapper:TestWrapper});
    const accept=await screen.findByRole("button",{name:"Accept and generate"});
    act(()=>{fireEvent.click(accept);fireEvent.click(accept);});
    await waitFor(()=>expect(acceptPromptAgentDraft).toHaveBeenCalledTimes(1));
    if(change==="edit")fireEvent.change(screen.getByRole("textbox"),{target:{value:"A newer draft"}});
    else {activeConversationId="conversation-new";view.rerender(<GeneratePage/>);}
    await act(async()=>resolve({id:"agent-session-1",status:"accepted",accepted_prompt:"Accepted draft"}));
    expect(generateImage).not.toHaveBeenCalled();expect(editImage).not.toHaveBeenCalled();
    if (change === "navigate") {
      fireEvent.click(screen.getByRole("button", { name: "Deep thinking" }));
      expect(screen.getByRole("textbox")).toHaveValue("");
      fireEvent.change(screen.getByRole("textbox"), {target:{value:"New conversation draft"}});
    } else {
      expect(screen.getByRole("textbox")).toHaveValue("A newer draft");
    }
    await waitFor(()=>expect(screen.getByRole("button",{name:"Generate"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button",{name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(1));
    expect(sendPromptAgentMessage).not.toHaveBeenCalled();
  });

  it("retries a failed acceptance without sending a new agent message even with an empty composer", async () => {
    sessionStorage.setItem("astro:provider-settings-draft:v1",JSON.stringify({request:{prompt:"",model:"gpt-image-2",size:"auto",quality:"auto",background:"auto",outputFormat:"png",moderation:"auto",inputFidelity:"high",imageCount:1,editSources:[]},recipeWarnings:[],composerMode:"deep-thinking",editingPromptMessageId:null,promptAgentSessionId:"agent-session-1",selectedPromptAgentConfigId:"text",promptAgentMessages:[{id:"ready",session_id:"agent-session-1",role:"assistant",content:"Ready",draft_prompt:"Accepted draft",ready_to_generate:true,selected_skill_ids:[],suggested_params:{},created_at:"2026-11-13"}]}));
    getLlmConfigs.mockResolvedValue([{id:"text",name:"Writer",capability:"text",enabled:true}]);
    acceptPromptAgentDraft.mockRejectedValueOnce(new Error("private provider error"));
    render(<GeneratePage/>,{wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button",{name:"Accept and generate"}));
    await screen.findByText("promptVision.analysisFailed");
    expect(screen.queryByText("private provider error")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("");
    fireEvent.click(screen.getByRole("button",{name:"promptVision.retry"}));
    await waitFor(()=>expect(acceptPromptAgentDraft).toHaveBeenCalledTimes(2));
    expect(startPromptAgentSession).not.toHaveBeenCalled();expect(sendPromptAgentMessage).not.toHaveBeenCalled();
    await waitFor(()=>expect(generateImage).toHaveBeenCalledTimes(1));
  });

  it("restores the selected Agent config across a provider-settings visit", async () => {
    getLlmConfigs.mockResolvedValue([{id:"first",name:"First writer",capability:"text",enabled:true},{id:"second",name:"Second writer",capability:"text",enabled:true}]);
    getModelProviderProfiles.mockResolvedValue({ active_provider_id: null, profiles: [] });
    const view = render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Deep thinking"}));
    fireEvent.change(await screen.findByRole("combobox", { name: "generate.llm.selectLlm" }), { target: { value: "second" } });
    fireEvent.change(screen.getByRole("textbox"), {target:{value:"Preserve selected writer"}});
    fireEvent.click(await screen.findByRole("button", {name:"generate.configureProvider"}));
    view.unmount();
    render(<GeneratePage/>, {wrapper:TestWrapper});
    await screen.findByDisplayValue("Preserve selected writer");
    fireEvent.click(screen.getByRole("button", {name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession.mock.calls[0]?.[0]).toMatchObject({configId:"second"}));
  });

  it("ignores an old Agent response after an explicit config change", async () => {
    getLlmConfigs.mockResolvedValue([{id:"first",name:"First writer",capability:"text",enabled:true},{id:"second",name:"Second writer",capability:"text",enabled:true}]);
    let resolve!: (value: unknown)=>void;
    startPromptAgentSession.mockReturnValueOnce(new Promise(yes=>{resolve=yes;}));
    render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Deep thinking"}));
    fireEvent.change(await screen.findByRole("combobox", { name: "generate.llm.selectLlm" }), { target: { value: "first" } });
    fireEvent.change(screen.getByRole("textbox"), {target:{value:"Keep this idea"}});
    fireEvent.click(screen.getByRole("button", {name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(1));
    fireEvent.change(await screen.findByRole("combobox", { name: "generate.llm.selectLlm" }), { target: { value: "second" } });
    await act(async()=>resolve({session:{id:"old-config-session"},messages:[]}));
    expect(screen.getByRole("textbox")).toHaveValue("Keep this idea");
    await waitFor(()=>expect(screen.getByRole("button", {name:"Generate"})).toBeEnabled());
    fireEvent.click(screen.getByRole("button", {name:"Generate"}));
    await waitFor(()=>expect(startPromptAgentSession).toHaveBeenCalledTimes(2));
    expect(startPromptAgentSession.mock.calls[1][0].configId).toBe("second");
    expect(sendPromptAgentMessage).not.toHaveBeenCalled();
  });

  it("keeps an accepted model's aspect and resolution when provider setup interrupts generation", async () => {
    sessionStorage.setItem("astro:provider-settings-draft:v1", JSON.stringify({
      request:{prompt:"Refine",model:"gpt-image-2",size:"auto",quality:"auto",background:"auto",outputFormat:"png",moderation:"auto",inputFidelity:"high",imageCount:1,editSources:[]},
      recipeWarnings:[],composerMode:"deep-thinking",editingPromptMessageId:null,promptAgentSessionId:"agent-session-1",selectedPromptAgentConfigId:"text",
      promptAgentMessages:[{id:"ready",session_id:"agent-session-1",role:"assistant",content:"Ready",draft_prompt:"Accepted draft",ready_to_generate:true,selected_skill_ids:[],suggested_params:{model:"nano-banana"},created_at:"2026-11-13"}],
    }));
    getModelProviderProfiles.mockResolvedValue({active_provider_id:null,profiles:[]});
    render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Accept and generate"}));
    await screen.findByDisplayValue("Final prompt");
    fireEvent.click(await screen.findByRole("button", {name:"generate.configureProvider"}));
    const saved = JSON.parse(sessionStorage.getItem("astro:provider-settings-draft:v1")!);
    expect(saved.request).toMatchObject({model:"nano-banana",aspectRatio:"1:1",resolution:"1K"});
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("waits for pending Agent acceptance before saving a provider-settings draft", async () => {
    sessionStorage.setItem("astro:provider-settings-draft:v1", JSON.stringify({
      request:{prompt:"",model:"gpt-image-2",size:"auto",quality:"auto",background:"auto",outputFormat:"png",moderation:"auto",inputFidelity:"high",imageCount:1,editSources:[]},
      recipeWarnings:[],composerMode:"deep-thinking",editingPromptMessageId:null,promptAgentSessionId:"agent-session-1",selectedPromptAgentConfigId:"text",
      promptAgentMessages:[{id:"ready",session_id:"agent-session-1",role:"assistant",content:"Ready",draft_prompt:"Accepted draft",ready_to_generate:true,selected_skill_ids:[],suggested_params:{},created_at:"2026-11-13"}],
    }));
    getModelProviderProfiles.mockResolvedValue({active_provider_id:null,profiles:[]});
    let resolve!: (value: unknown)=>void;
    acceptPromptAgentDraft.mockReturnValueOnce(new Promise(yes=>{resolve=yes;}));
    render(<GeneratePage/>, {wrapper:TestWrapper});
    fireEvent.click(await screen.findByRole("button", {name:"Accept and generate"}));
    await waitFor(()=>expect(acceptPromptAgentDraft).toHaveBeenCalledTimes(1));
    const configure = await screen.findByRole("button", {name:"generate.configureProvider"});
    expect(configure).toBeDisabled();
    fireEvent.click(configure);
    expect(sessionStorage.getItem("astro:provider-settings-draft:v1")).toBeNull();
    await act(async()=>resolve({id:"agent-session-1",status:"accepted",accepted_prompt:"Accepted draft"}));
    const restoredAction = await screen.findByRole("button", {name:"generate.configureProvider"});
    await waitFor(()=>expect(restoredAction).toBeEnabled());
    fireEvent.click(restoredAction);
    const saved = JSON.parse(sessionStorage.getItem("astro:provider-settings-draft:v1")!);
    expect(saved.promptAgentSessionId).toBeNull();
    expect(saved.request.prompt).toBe("Accepted draft");
    expect(generateImage).not.toHaveBeenCalled();
  });

});
