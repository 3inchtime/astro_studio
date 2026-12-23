import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IMAGE_MODEL_CATALOG } from "../../lib/modelCatalog";
import de from "../../locales/nodes.de.json";
import en from "../../locales/nodes.en.json";
import es from "../../locales/nodes.es.json";
import fr from "../../locales/nodes.fr.json";
import { ComparisonResultsDialog, ComparisonSetupDialog, type ComparisonRun } from "./ComparisonDialogs";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, args?: Record<string, unknown>) =>
    args ? [key, ...Object.values(args)].join(" ") : key }),
}));
vi.mock("./WorkflowImage", () => ({ default: ({ path, alt }: { path: string; alt: string }) => <img src={path} alt={alt} /> }));

afterEach(cleanup);
const [first, second, third] = IMAGE_MODEL_CATALOG;

describe("model comparison dialogs", () => {
  it.each(Object.entries({ de, en, es, fr }))("uses count-independent request and image labels in %s", (_, translation) => {
    expect(translation.compare.estimate).toMatch(/^\p{L}.+ \{\{requests\}\} · \p{L}.+ \{\{images\}\}$/u);
  });

  it("offers configuration and disables submission when no eligible models are configured", () => {
    render(<ComparisonSetupDialog options={[]} onStart={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("link")).toHaveAttribute("href", expect.stringContaining("tab=model"));
    expect(screen.getByRole("button", { name: "nodes.compare.start" })).toBeDisabled();
  });

  it("counts eligible selected models and their expected images before running", () => {
    const onStart = vi.fn();
    render(<ComparisonSetupDialog initialModels={[first.id, third.id]}
      options={[{ model: first.id, provider: "One", imageCount: 3 }, { model: second.id, provider: "Two", imageCount: 1 }, { model: third.id, provider: "Two", imageCount: 2, disabledReason: "Unavailable" }]}
      onStart={onStart} onClose={vi.fn()} />);
    const start = screen.getByRole("button", { name: "nodes.compare.start" });
    expect(start).toBeDisabled();
    expect(screen.getByText("nodes.compare.estimate 1 3")).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /Unavailable/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: second.i18nKey }));
    expect(screen.getByText("nodes.compare.estimate 2 4")).toBeVisible();
    fireEvent.click(start);
    expect(onStart).toHaveBeenCalledWith([first.id, second.id]);
  });

  it("synchronizes zoom and keyboard pan across outputs and continues the chosen variant", () => {
    const onContinue = vi.fn();
    const onClose = vi.fn();
    const runs: ComparisonRun[] = [
      { id: "a", model: first.id, status: "completed", images: ["a1.png", "a2.png"] },
      { id: "b", model: second.id, status: "completed", images: ["b1.png"] },
    ];
    const { baseElement } = render(<ComparisonResultsDialog runs={runs} onContinue={onContinue} onRetry={vi.fn()} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "nodes.zoomIn" }));
    fireEvent.keyDown(screen.getAllByRole("group")[0], { key: "ArrowRight" });
    const transforms = () => [...baseElement.querySelectorAll<HTMLElement>(".comparison-image-inner")].map(item => item.style.transform);
    expect(transforms()).toEqual(Array(2).fill("translate(-5%, 0%) scale(1.5)"));
    fireEvent.click(screen.getByRole("button", { name: "nodes.compare.reset" }));
    expect(transforms()).toEqual(Array(2).fill("translate(0%, 0%) scale(1)"));
    const card = within(screen.getByRole("region", { name: first.i18nKey }));
    fireEvent.click(card.getByRole("button", { name: `nodes.compare.image ${first.i18nKey} 2` }));
    fireEvent.click(card.getByRole("button", { name: "nodes.compare.continue" }));
    expect(onContinue).toHaveBeenCalledWith("a", "a2.png");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("retries only the selected terminal failure", () => {
    const onRetry = vi.fn();
    render(<ComparisonResultsDialog runs={[
      { id: "a", model: first.id, status: "failed", images: [], error: "Request failed" },
      { id: "b", model: second.id, status: "uncertain", images: [] },
      { id: "c", model: third.id, status: "running", images: [] },
    ]} onContinue={vi.fn()} onRetry={onRetry} onClose={vi.fn()} />);
    expect(screen.getByText("Request failed")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "nodes.compare.retry" }));
    expect(onRetry).toHaveBeenCalledWith("a");
    expect(screen.queryByRole("button", { name: "nodes.compare.continue" })).toBeNull();
  });
});
