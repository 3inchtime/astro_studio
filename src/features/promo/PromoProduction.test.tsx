import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { createCanvasDocumentContent } from "../../lib/canvas/document";
import { DEFAULT_IMAGE_MODEL } from "../../lib/modelCatalog";
import { pickPromoImage } from "./commands";
import { attachLayout, localBlueprint } from "./layout/layout";
import { makeTarget } from "./generation";
import { PromoProduction } from "./PromoProduction";
import type { ProductionDraft } from "./types";

vi.mock("./commands", () => ({ pickPromoImage: vi.fn() }));

function setup(withCandidate = false, productionDraft?: ProductionDraft) {
  const labels = { title: "Test", body: "Description", hero: "Photo", version: "Front", detail: "Date", group: "Group" };
  const content = attachLayout(createCanvasDocumentContent(), localBlueprint("A chair", labels), labels);
  if (productionDraft) content.promo!.variants[0].productionDraft = productionDraft;
  if (withCandidate) {
    const variant = content.promo!.variants[0];
    variant.source = { id: "input", path: "/input.png", width: 800, height: 600 };
    const image = { id: "out", path: "/result.png", width: 800, height: 600 };
    content.generation_requests = [{
      request_id: "request", frame: content.frame, project_id: null, prompt: "Chair", status: "completed",
      image_ids: [image.id], created_at: "", promoTarget: makeTarget(content, variant, "concept"),
      promoCandidates: [{ requestId: "request", imageId: image.id, image }],
    }];
  }
  const historyPresentRef = { current: content };
  const updateContent = vi.fn(() => true);
  const onOpenCamera = vi.fn();
  const props = {
    tab: "generate" as const,
    session: { content, historyPresentRef, loadedDocumentId: "doc", isDocumentReady: () => true, updateContent },
    generation: { activeJobs: {}, imageModel: DEFAULT_IMAGE_MODEL, isPromoGenerating: () => false },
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

it("compares a candidate with its original and returns keyboard focus when dismissed", () => {
  setup(true);
  const toggle = screen.getByRole("button", { name: "Compare with input" });
  fireEvent.click(toggle);
  const divider = screen.getByRole("slider", { name: "Compare with input" });
  expect(divider).toHaveFocus();
  expect(screen.getByRole("img", { name: "Result" })).toHaveAttribute("src", "/result.png");
  fireEvent.change(divider, { target: { value: "75" } });
  expect(screen.getByRole("img", { name: "Input" }).parentElement).toHaveStyle({ clipPath: "inset(0 25% 0 0)" });
  fireEvent.keyDown(divider, { key: "Escape" });
  expect(screen.queryByRole("slider", { name: "Compare with input" })).not.toBeInTheDocument();
  expect(toggle).toHaveFocus();
});

it("keeps a saved incompatible resolution visible but prevents reusing it", () => {
  setup(false, { mode: "concept", brief: "A chair", model: "nano-banana-pro", output: "16:9", resolution: "4K" });
  expect(screen.getByRole("option", { name: "4K" })).toBeDisabled();
  expect(screen.getByRole("option", { name: "2K" })).toBeEnabled();
  expect(screen.getByText(/can’t save this size/)).toBeInTheDocument();
});
