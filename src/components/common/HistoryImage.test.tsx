import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { importCanvasAsset, pickSourceImages } from "../../lib/api";
import HistoryImage from "./HistoryImage";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../lib/api", () => ({ importCanvasAsset: vi.fn(), pickSourceImages: vi.fn(), toAssetUrl: (path:string) => path }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({t: (key:string) => key}) }));

describe.each(["generation", "extraction"] as const)("missing %s reference", owner => {
  it("retains its filename through cancellation and retries, then loads the managed replacement", async () => {
    const onRelink = vi.fn();
    const index = owner === "generation" ? 1 : undefined;
    vi.mocked(pickSourceImages).mockResolvedValueOnce([]).mockResolvedValue(["/picked.png"]);
    vi.mocked(importCanvasAsset).mockResolvedValue({id:"asset",file_path:"/managed.png"});
    vi.mocked(invoke).mockRejectedValueOnce(new Error("Save failed")).mockResolvedValue(undefined);
    render(<HistoryImage owner={owner} recordId="saved" index={index} path="/gone/reference.png" onRelink={onRelink}/>);
    fireEvent.error(screen.getByRole("img", {name:"reference.png"}));
    const relink = screen.getByRole("button", {name:"generationDesign.relink"});
    fireEvent.click(relink);
    await waitFor(() => expect(relink).toBeEnabled());
    expect(screen.getByTitle("/gone/reference.png")).toHaveTextContent("reference.png");
    fireEvent.click(relink);
    expect(await screen.findByRole("alert")).toHaveTextContent("Save failed");
    expect(onRelink).not.toHaveBeenCalled();
    fireEvent.click(relink);
    expect(await screen.findByRole("img", {name:"managed.png"})).toHaveAttribute("src","/managed.png");
    expect(invoke).toHaveBeenLastCalledWith("relink_history_image", {owner, recordId:"saved", index:index ?? null, oldPath:"/gone/reference.png", newPath:"/managed.png"});
    expect(onRelink).toHaveBeenCalledWith("/managed.png");
  });
});
