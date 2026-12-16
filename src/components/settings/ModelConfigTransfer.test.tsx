import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { ModelConfigTransfer } from "./ModelConfigTransfer";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const preview = { token: "reviewed", providers: 2, services: 1, keys: 3, origins: ["https://example.test"] };
const button = (name: string) => screen.getByRole("button", { name });
beforeEach(() => { vi.mocked(invoke).mockReset(); });

it("requires an explicit plaintext choice for each export and handles file picker cancellation", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(preview).mockResolvedValueOnce(null);
  render(<ModelConfigTransfer disabled={false} onImported={vi.fn()} />);
  fireEvent.click(button("credentials.exportConfig"));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByRole("alert")).toHaveTextContent("credentials.plaintext");
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(button("credentials.exportPlain"));
  expect(await screen.findByRole("status")).toHaveTextContent("credentials.exported");
  expect(invoke).toHaveBeenCalledWith("export_model_config", { includeKeys: true });
  fireEvent.click(button("credentials.exportConfig"));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "credentials.exportConfig" }));
  expect(invoke).toHaveBeenLastCalledWith("export_model_config", { includeKeys: false });
  await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("checkbox")).toBeEnabled());
  expect(screen.queryByRole("status")).toBeNull();
});

it("previews the origin, discards on Escape and refreshes only after a confirmed import", async () => {
  const onImported = vi.fn();
  vi.mocked(invoke).mockResolvedValueOnce(preview).mockResolvedValueOnce(null)
    .mockResolvedValueOnce(preview).mockResolvedValueOnce("gemini-nano-banana-3");
  render(<ModelConfigTransfer disabled={false} onImported={onImported} />);
  const trigger = button("credentials.importConfig");
  trigger.focus();
  fireEvent.click(trigger);
  expect(await screen.findByRole("dialog")).toHaveTextContent(preview.origins[0]);
  expect(invoke).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(invoke).toHaveBeenLastCalledWith("finish_model_import", { token: preview.token, confirm: false });
  expect(onImported).not.toHaveBeenCalled();
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: "credentials.confirmImport" }));
  expect(await screen.findByRole("status")).toHaveTextContent("credentials.imported");
  expect(invoke).toHaveBeenLastCalledWith("finish_model_import", { token: preview.token, confirm: true });
  expect(onImported).toHaveBeenCalledWith("gemini-nano-banana-3");
});

it("does not display untrusted file content or report failed imports as successful", async () => {
  const onImported = vi.fn();
  vi.mocked(invoke).mockRejectedValueOnce("secret-from-file");
  render(<ModelConfigTransfer disabled={false} onImported={onImported} />);
  fireEvent.click(button("credentials.importConfig"));
  expect(await screen.findByRole("alert")).toHaveTextContent("credentials.failed");
  expect(screen.queryByText("secret-from-file")).toBeNull();
  expect(onImported).not.toHaveBeenCalled();
});
