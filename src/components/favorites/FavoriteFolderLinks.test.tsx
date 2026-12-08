import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { GeneratedImage } from "../../types";
import FavoriteFolderLinks from "./FavoriteFolderLinks";

vi.mock("../../lib/api", () => ({
  getImageFolders: async (id: string) => id === "one" ? ["default", "art"] : ["art"],
  getPromptFavoriteFolders: async () => ["art", "default"],
}));
const folders = [{ id: "default", name: "Default", created_at: "" }, { id: "art", name: "Art", created_at: "" }];
it.each(["prompt", [{ id: "one" }, { id: "two" }] as GeneratedImage[]])("opens an assigned folder and can reveal additional memberships", async item => {
  const choose = vi.fn();
  render(<FavoriteFolderLinks folders={folders} item={item} onChoose={choose} />);
  fireEvent.click(await screen.findByRole("button", { name: "Art" }));
  expect(choose).toHaveBeenCalledWith("art");
  expect(screen.queryByRole("button", { name: "Default" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "+1" }));
  fireEvent.click(screen.getByRole("button", { name: "Default" }));
  expect(choose).toHaveBeenLastCalledWith("default");
});
