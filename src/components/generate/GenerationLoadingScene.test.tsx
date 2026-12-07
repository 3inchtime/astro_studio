import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GenerationLoadingScene from "./GenerationLoadingScene";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("GenerationLoadingScene", () => {
  it("keeps live previews in the same slot as the queue while announcing committed stages", () => {
    const { rerender } = render(<GenerationLoadingScene stage="queued" />);
    const slot = screen.getByRole("status").parentElement;
    expect(screen.getByRole("status")).toHaveTextContent("generationDesign.queued");
    rerender(<GenerationLoadingScene stage="local_processing" preview="data:image/png;base64,image" />);
    expect(screen.getByRole("status")).toHaveTextContent("generationDesign.local_processing");
    expect(screen.getByRole("img")).toHaveAttribute("src", "data:image/png;base64,image");
    expect(screen.getByRole("img").parentElement).toBe(slot);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
