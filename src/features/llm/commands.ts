import { invoke } from "@tauri-apps/api/core";
import { credentialWrite, credentialDraft } from "../../lib/credentialDraft";
import type { LlmConfig } from "../../types";

export function revealLlmApiKey(configId: string): Promise<string> {
  return invoke("reveal_llm_api_key", { configId });
}

export async function getLlmConfigs(): Promise<LlmConfig[]> {
  return (await invoke<LlmConfig[]>("get_llm_configs")).map(credentialDraft);
}

export async function saveLlmConfigs(configs: LlmConfig[]): Promise<void> {
  return invoke("save_llm_configs", { configs: configs.map(credentialWrite) });
}

export async function optimizePrompt(
  prompt: string,
  configId: string,
  imagePaths?: string[],
): Promise<string> {
  return invoke("optimize_prompt", {
    prompt,
    configId,
    imagePaths: imagePaths ?? null,
  });
}

export type DesignLlmRole = "layout" | "modeling";

export function getDesignLlmSelection(role: DesignLlmRole): Promise<string | null> {
  return invoke("get_design_llm_selection", { role });
}

// Generating immediately after a selection must use the new saved assignment.
const pendingSelections = new Map<DesignLlmRole, Promise<void>>();

export type ModelingEffort = "default" | "off" | "low" | "high" | "max";

let pendingEffort: Promise<ModelingEffort> | undefined;

export function getModelingEffort(configId: string, model: string): Promise<ModelingEffort> {
  return invoke("modeling_effort_preference", { configId, model });
}

export async function setModelingEffort(configId: string, model: string, change: ModelingEffort) {
  const write = invoke<ModelingEffort>("modeling_effort_preference", { configId, model, change });
  pendingEffort = write;
  try { return await write; }
  finally { if (pendingEffort === write) pendingEffort = undefined; }
}

export function pendingDesignLlmSelection(role: DesignLlmRole) {
  return Promise.all([pendingSelections.get(role), role === "modeling" ? pendingEffort : undefined]);
}

export async function setDesignLlmSelection(role: DesignLlmRole, configId: string | null): Promise<void> {
  const write = invoke<void>("set_design_llm_selection", { role, configId });
  pendingSelections.set(role, write);
  try {
    await write;
  } finally {
    if (pendingSelections.get(role) === write) pendingSelections.delete(role);
  }
}

export interface AvailableLlmModel {
  id: string;
  imageInput: boolean | null;
}

export function listAvailableLlmModels(config: LlmConfig): Promise<AvailableLlmModel[]> {
  return invoke("list_available_llm_models", {
    request: {
      protocol: config.protocol,
      baseUrl: config.base_url,
      savedId: config.api_key_configured ? config.id : null,
      credentialUpdate: credentialWrite(config).credential_update,
    },
  });
}
