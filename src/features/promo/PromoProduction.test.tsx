import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { createCanvasDocumentContent } from "../../lib/canvas/document";
import { DEFAULT_IMAGE_MODEL } from "../../lib/modelCatalog";
import { pickPromoImage } from "./commands";
import { attachLayout, localBlueprint } from "./layout/layout";
import { PromoProduction } from "./PromoProduction";

vi.mock("./commands", () => ({ pickPromoImage: vi.fn() }));

function setup() {
  const labels = { title: "Test", body: "Description", hero: "Photo", version: "Front", detail: "Date", group: "Group" };
  const content = attachLayout(createCanvasDocumentContent(), localBlueprint("A chair", labels), labels);
  const historyPresentRef = { current: content };
  const updateContent = vi.fn(() => true);
  const onOpenCamera = vi.fn();
  const props = {
    tab: "generate" as const,
    session: { content, historyPresentRef, loadedDocumentId: "doc", isDocumentReady: () => true, updateContent },
    generation: { imageModel: DEFAULT_IMAGE_MODEL, isPromoGenerating: () => false },
    onOpenCamera,
  };
  render(<QueryClientProvider client={new QueryClient()}><PromoProduction {...props as unknown as Parameters<typeof PromoProduction>[0]} /></QueryClientProvider>);
  return { onOpenCamera, updateContent, historyPresentRef };
}

beforeEach(async () => {
  vi.resetAllMocks();
  await i18n.changeLanguage("en");
});

it("lets an empty visual acquire its source photo in place or open its camera", async () => {
  const { onOpenCamera, updateContent } = setup();
  const photo = { id: "source", path: "photo.jpeg", width: 800, height: 600 };
  expect(screen.getByRole("heading", { name: "Source image", level: 2 })).toBeInTheDocument();
  vi.mocked(pickPromoImage).mockResolvedValue(photo);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Choose a photo" })));
  expect(updateContent).toHaveBeenCalledWith(expect.objectContaining({
    promo: expect.objectContaining({ variants: [expect.objectContaining({ source: photo })] }),
  }), undefined, "doc");
  fireEvent.click(screen.getByRole("button", { name: "Open camera" }));
  expect(onOpenCamera).toHaveBeenCalledOnce();
});

it("keeps an independently acquired source when a delayed photo selection finishes", async () => {
  const { historyPresentRef, updateContent } = setup();
  const asset = { id: "first", path: "first.jpeg", width: 10, height: 10 };
  let resolve!: (value: typeof asset) => void;
  vi.mocked(pickPromoImage).mockReturnValue(new Promise(done => { resolve = done; }));
  fireEvent.click(screen.getByRole("button", { name: "Choose a photo" }));
  const content = historyPresentRef.current;
  historyPresentRef.current = { ...content, promo: { ...content.promo!, variants: content.promo!.variants.map(v => ({ ...v, source: asset })) } };
  await act(async () => resolve({ ...asset, id: "late" }));
  expect(updateContent).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("input changed");
});
