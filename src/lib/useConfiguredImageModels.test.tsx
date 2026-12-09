import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { defaultProviderProfileForModel } from "./modelProviderProfiles";
import { getModelProviderProfiles } from "./api";
import { isConfiguredImageProfile, useConfiguredImageModels } from "./useConfiguredImageModels";

vi.mock("./api", () => ({ getModelProviderProfiles: vi.fn() }));

const ready = { ...defaultProviderProfileForModel("gpt-image-2"), api_key_configured: true };
const full = { ...ready, endpoint_settings: { ...ready.endpoint_settings, mode: "full_url" as const, edit_url: "" } };

it("checks the active operation's resolved URL and credential status", () => {
  expect(isConfiguredImageProfile("gpt-image-2", full, false)).toBe(true);
  expect(isConfiguredImageProfile("gpt-image-2", full, true)).toBe(false);
  expect(isConfiguredImageProfile("nano-banana", full, true)).toBe(true);
  expect(isConfiguredImageProfile("gemini-nano-banana-2.1", full, true)).toBe(false);
  expect(isConfiguredImageProfile("gpt-image-2", { ...ready, api_key_configured: false }, false)).toBe(false);
  expect(isConfiguredImageProfile("gpt-image-2", { ...ready, endpoint_settings: { ...ready.endpoint_settings, base_url: "invalid" } }, false)).toBe(false);
});

it("offers only active configured routes and keeps other providers when one read fails", async () => {
  vi.mocked(getModelProviderProfiles).mockImplementation(async model => {
    if (model === "nano-banana") throw Error("read failed");
    const profiles = [{ ...ready, id: "saved", name: "My provider" }, { ...ready, id: "empty", api_key_configured: false }];
    return { profiles, active_provider_id: model === "gpt-image-2" ? "saved" : "empty" };
  });
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useConfiguredImageModels(false), { wrapper });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.models).toEqual([{ model: "gpt-image-2", provider: "My provider" }]);
});

it("does not advertise the unlisted GPT Image 2.5 ID on the official OpenAI endpoint", () => {
  expect(isConfiguredImageProfile("gpt-image-2.5", { ...ready, generation_available: true }, false)).toBe(false);
  expect(isConfiguredImageProfile("gpt-image-2.5", {
    ...ready, generation_available: true,
    endpoint_settings: { ...ready.endpoint_settings, base_url: "https://gateway.example/v1" },
  }, false)).toBe(true);
});
