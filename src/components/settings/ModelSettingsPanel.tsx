import { useEffect, useState } from "react";
import { CredentialInput } from "./CredentialInput";
import { revealProviderApiKey } from "../../features/settings/commands";
import { Check, Circle, CircleCheck, Globe, KeyRound, Plus, RotateCcw, Route, Save, SquarePen, Trash2, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { motion } from "framer-motion";

import type { TFunction } from "i18next";
import type {
  EndpointMode,
  ImageModel,
  ModelProviderProfilesState,
} from "../../types";
import { getImageModelCatalogEntry, IMAGE_MODEL_CATALOG, isImageModelRetired } from "../../lib/modelCatalog";
import {
  defaultBaseUrlForModel,
  defaultEditUrlForModel,
  defaultGenerationUrlForModel,
  modelSupportsEdit,
  usesSharedEditEndpoint,
} from "../../lib/settingsEndpoints";
import { useModelsWithSavedKeys } from "../../lib/useConfiguredImageModels";
import { cardVariants, sectionVariants } from "./settingsMotion";
import { ProviderDiagnostics } from "./ProviderDiagnostics";
import { LlmConfigSection } from "./LlmConfigSection";

interface ModelSettingsPanelProps {
  t: TFunction;
  imageModel: ImageModel;
  modelSaved: boolean;
  providerState: ModelProviderProfilesState;
  providerReadState?: "loading" | "ready" | "error";
  onRetryProviderLoad?: () => void;
  selectedProviderId: string;
  providerSaved: boolean;
  providerDirty?: boolean;
  onSelectImageModel: (model: ImageModel) => void;
  onSaveModel: () => void;
  onSelectProvider: (providerId: string) => void;
  onProviderNameChange: (name: string) => void;
  onProviderApiKeyChange: (apiKey: string) => void;
  onProviderApiKeyClear?: () => void;
  onProviderEndpointModeChange: (mode: EndpointMode) => void;
  onProviderBaseUrlChange: (url: string) => void;
  onProviderGenerationUrlChange: (url: string) => void;
  onProviderEditUrlChange: (url: string) => void;
  onCreateProvider: () => void;
  onDeleteProvider: (providerId: string) => void;
  onSetActiveProvider: (providerId: string) => void;
  onSaveProvider: () => void;
  onCancelProviderEdit: () => void;
}

const modelBrands = [...new Set(IMAGE_MODEL_CATALOG.map(entry => entry.provider))];
const brandNames: Record<string, string> = { openai: "OpenAI", google: "Google" };

export function ModelSettingsPanel({
  t,
  imageModel,
  modelSaved,
  providerState,
  providerReadState = "ready",
  onRetryProviderLoad,
  selectedProviderId,
  providerSaved,
  providerDirty = true,
  onSelectImageModel,
  onSaveModel,
  onSelectProvider,
  onProviderNameChange,
  onProviderApiKeyChange,
  onProviderApiKeyClear,
  onProviderEndpointModeChange,
  onProviderBaseUrlChange,
  onProviderGenerationUrlChange,
  onProviderEditUrlChange,
  onCreateProvider,
  onDeleteProvider,
  onSetActiveProvider,
  onSaveProvider,
  onCancelProviderEdit,
}: ModelSettingsPanelProps) {
  const selectedProvider =
    providerState.profiles.find((provider) => provider.id === selectedProviderId) ??
    providerState.profiles[0];
  const currentModel = getImageModelCatalogEntry(imageModel);
  const [brand, setBrand] = useState(currentModel.provider);
  useEffect(() => {
    setBrand(currentModel.provider);
  }, [imageModel, currentModel.provider]);

  const visibleModels = IMAGE_MODEL_CATALOG.filter(entry => entry.provider === brand && !isImageModelRetired(entry));
  const modelsWithSavedKeys = useModelsWithSavedKeys(providerReadState === "loading" ? [] :
    visibleModels.map(entry => entry.id).filter(id => id !== imageModel));
  const currentModelHasKey = providerReadState === "ready" && providerState.profiles.some(p => p.api_key_configured);

  const modelPicker = (
    <div className="settings-model-picker">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{t("settings.imageGenerationConfig")}</h3>
        <div className="flex items-center gap-2">
          {brand !== currentModel.provider && <span className="text-xs text-muted">{currentModel.label}</span>}
          <IconButton showLabel
            icon={modelSaved ? Check : Save}
            label={t(modelSaved ? "settings.saved" : "settings.saveModel")}
            onClick={onSaveModel}
            className="studio-control focus-ring studio-button"
          />
        </div>
      </div>
      <div className="settings-model-brands" role="group" aria-label={t("studio.imageProvider")}>
        {modelBrands.map(id => (
          <button key={id} type="button" className="focus-ring" aria-pressed={brand === id} onClick={() => setBrand(id)}>
            {brandNames[id] ?? id}
          </button>
        ))}
      </div>
      <div className="settings-model-list" role="group" aria-label={brandNames[brand] ?? brand}>
        {visibleModels.map(entry => {
          const selected = imageModel === entry.id;
          const hasSavedKey = selected ? currentModelHasKey : modelsWithSavedKeys.has(entry.id);
          const configuredLabel = hasSavedKey ? t("credentials.configured") : undefined;
          const Indicator = selected ? CircleCheck : Circle;
          return (
            <button key={entry.id} type="button" className="settings-model-choice focus-ring"
              aria-pressed={selected} aria-description={configuredLabel} title={configuredLabel}
              onClick={() => onSelectImageModel(entry.id)}>
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span>{entry.label}</span>
                {configuredLabel && <KeyRound size={14} aria-hidden="true" />}
              </span>
              <Indicator size={17} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
  if (providerReadState === "error") {
    return (
      <section className="space-y-4">
        {modelPicker}
        <div role="alert" className="flex items-center justify-between gap-2 text-sm text-error">
          <span>{t("credentials.providerLoadFailed")}</span>
          <IconButton icon={RotateCcw} label={t("studio.settings.retry")} onClick={onRetryProviderLoad} />
        </div>
        <LlmConfigSection />
      </section>
    );
  }
  if (!selectedProvider) {
    return (
      <motion.div
        key="model"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
      >
        <motion.section
          custom={0}
          variants={sectionVariants}
          initial="hidden"
          animate="visible"
          className="space-y-4"
        >
          <motion.div
            custom={0}
            variants={cardVariants}
            initial="hidden"
            animate="visible"
            className="border-b border-border-subtle pb-6"
          >
            {modelPicker}
            <div>
              <div className="settings-provider-layout">
                <div className="settings-provider-index space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-foreground">{t("settings.providers")}</h4>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{t("settings.providersDesc")}</p>
                    </div>
                    <IconButton
                      icon={Plus}
                      label={t("settings.newProvider")}
                      onClick={onCreateProvider}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-muted transition-colors hover:border-border hover:text-foreground"
                    />
                  </div>
                </div>

                <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[12px] border border-dashed border-border-subtle bg-surface text-center">
                  <p className="text-xs text-muted">{t("settings.providersDesc")}</p>
                  <motion.button
                    aria-label={t("settings.newProvider")}
                    title={t("settings.newProvider")}
                    type="button"
                    onClick={onCreateProvider}
                    className="mt-3 flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary/20 bg-surface px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50 font-medium text-foreground transition-colors hover:border-primary/35 hover:bg-subtle"
                  >
                    <Plus size={17} aria-hidden="true" />
                  </motion.button>
                </div>
              </div>
            </div>
          </motion.div>

          <LlmConfigSection />
        </motion.section>
      </motion.div>
    );
  }
  const hasSavedKey = selectedProvider.api_key_configured && selectedProvider.credential_update?.action !== "clear";
  const endpointSettings = selectedProvider.endpoint_settings;
  const base = endpointSettings.base_url.trim().replace(/\/+$/, "") || currentModel.connectionDefaults.baseUrl;
  const previewUrl = (kind: "generationUrl" | "editUrl") => {
    if (currentModel.protocol === "gemini-generate-content") {
      if (base.endsWith(":generateContent")) return base;
      if (base.endsWith(currentModel.providerModelId)) return base + ":generateContent";
    }
    return base + currentModel.connectionDefaults[kind].slice(currentModel.connectionDefaults.baseUrl.length);
  };
  // Empty URLs use the model defaults. Only validate fields used by this mode.
  const validEndpoint = (value: string) => {
    if (!value.trim()) return true;
    try { return ["https:", "http:"].includes(new URL(value.trim()).protocol); }
    catch { return false; }
  };
  const invalidName = !selectedProvider.name.trim();
  const invalidBaseUrl = endpointSettings.mode === "base_url" && !validEndpoint(endpointSettings.base_url);
  const invalidGenerationUrl = endpointSettings.mode === "full_url" && !validEndpoint(endpointSettings.generation_url);
  const invalidEditUrl = endpointSettings.mode === "full_url" && modelSupportsEdit(imageModel) && !usesSharedEditEndpoint(imageModel) && !validEndpoint(endpointSettings.edit_url);
  const invalidProvider = invalidName || invalidBaseUrl || invalidGenerationUrl || invalidEditUrl;
  const displayKey = selectedProvider.api_key ?? "";
  const selectedProviderIsActive = selectedProvider.id === providerState.active_provider_id;

  return (
    <motion.div
      key="model"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <motion.section
        custom={0}
        variants={sectionVariants}
        initial="hidden"
        animate="visible"
        className="space-y-4"
      >
        <motion.div
          custom={0}
          variants={cardVariants}
          initial="hidden"
          animate="visible"
          className="border-b border-border-subtle pb-6"
        >
          {modelPicker}
          <fieldset disabled={providerReadState === "loading"} aria-busy={providerReadState === "loading"} className="min-w-0 border-0 p-0">
            <div className="settings-provider-layout">
              <div className="settings-provider-index space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">{t("settings.providers")}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{t("settings.providersDesc")}</p>
                  </div>
                  <IconButton
                    icon={Plus}
                    label={t("settings.newProvider")}
                    onClick={onCreateProvider}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-muted transition-colors hover:border-border hover:text-foreground"
                  />
                </div>
                <div className="settings-provider-list space-y-2">
                  {providerState.profiles.map((provider) => {
                    const selected = provider.id === selectedProvider.id;
                    const active = provider.id === providerState.active_provider_id;

                    return (
                      <div
                        key={provider.id}
                        className={`relative rounded-lg border p-2.5 text-left transition-colors ${
                          selected
                            ? "border-primary bg-surface"
                            : "border-border-subtle bg-surface hover:border-border hover:bg-subtle/25"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-foreground">{provider.name}</p>
                            <p className="mt-1 truncate font-mono text-xs text-muted">
                              {provider.api_key_configured ? t("credentials.configured") : t("settings.noApiKey")}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <IconButton
                              icon={selected ? CircleCheck : SquarePen}
                              label={provider.name}
                              aria-pressed={selected}
                              onClick={() => onSelectProvider(provider.id)}
                              className="settings-row-action"
                            />
                            {active && (
                              <span className="rounded-[6px] border border-transparent bg-surface px-1.5 py-0.5 text-xs font-medium text-primary">
                                {t("settings.activeProvider")}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            <div className="min-w-0 space-y-4">
              <div className="min-w-0 space-y-3">
                <div className="grid gap-3 border-b border-border-subtle pb-4">
                  <div className="settings-credential-grid">
                    <div className="settings-credential-field">
                      <label htmlFor="provider-name" className="text-xs font-medium text-muted">{t("settings.providerName")}</label>
                      <input id="provider-name" type="text" value={selectedProvider.name}
                        aria-invalid={invalidName} aria-describedby={invalidName ? "provider-name-error" : undefined}
                        onChange={(e) => onProviderNameChange(e.target.value)}
                        placeholder={t("settings.providerNamePlaceholder")}
                        className="studio-input focus-ring h-10 w-full rounded-lg px-3 text-sm placeholder:text-muted" />
                    </div>
                    <div className="settings-credential-field">
                      <label htmlFor="provider-api-key" className="text-xs font-medium text-muted">{t("settings.apiKey")}</label>
                      <CredentialInput id="provider-api-key" draft={displayKey}
                        key={JSON.stringify([imageModel, selectedProvider.id])}
                        savedMask={hasSavedKey ? selectedProvider.api_key_masked || "••••••••" : null}
                        placeholder={t("settings.apiKeyPlaceholder")} describedBy="provider-key-help"
                        reveal={() => revealProviderApiKey(imageModel, selectedProvider.id)} onChange={onProviderApiKeyChange} onClear={onProviderApiKeyClear} />
                    </div>
                    <div className="text-xs text-error">
                      {invalidName && <span id="provider-name-error" role="alert">{t("studio.settings.nameRequired", { defaultValue: "Enter a provider name." })}</span>}
                    </div>
                    <div className="settings-credential-help flex items-start gap-2">
                      <p id="provider-key-help" aria-live="polite" className="text-xs leading-relaxed text-muted">
                        {t(selectedProvider.credential_update?.action === "clear" ? "credentials.clearPending"
                          : hasSavedKey ? "credentials.configured" : displayKey ? "credentials.localHint" : "credentials.missingKeyHint")}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 border-b border-border-subtle pb-4">
                  <div>
                    <h5 className="text-xs font-semibold text-foreground">{t("settings.endpoint")}</h5>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      {t("settings.endpointModeHint")}
                      {" "}{t("studio.settings.connectionHint", { defaultValue: "Saving stores these settings locally. It does not test the connection." })}
                    </p>
                  </div>

                  <div className="grid gap-2 rounded-lg border border-border-subtle bg-surface p-1 sm:grid-cols-2">
                    {(["base_url", "full_url"] as EndpointMode[]).map((mode) => (
                      <button
                        type="button"
                        aria-pressed={endpointSettings.mode === mode}
                        key={mode}
                        onClick={() => onProviderEndpointModeChange(mode)}
                        className={`focus-ring flex min-h-10 items-center justify-center gap-2 rounded-[8px] px-3 py-2 text-xs font-medium transition-colors ${
                          endpointSettings.mode === mode
                            ? "bg-subtle text-foreground"
                            : "text-muted hover:text-foreground"
                        }`}
                      >
                        {mode === "base_url" ? <Globe size={16} /> : <Route size={16} />}
                        <span>{t(mode === "base_url" ? "settings.endpointBaseUrlMode" : "settings.endpointFullUrlMode")}</span>
                      </button>
                    ))}
                  </div>

                  {endpointSettings.mode === "base_url" && !invalidBaseUrl && (
                    <dl className="grid gap-1 break-all text-xs text-muted">
                      <div><dt>{t("settings.generationUrl")}</dt><dd>{previewUrl("generationUrl")}</dd></div>
                      {currentModel.supportsEdit && previewUrl("editUrl") !== previewUrl("generationUrl") &&
                        <div><dt>{t("settings.editUrl")}</dt><dd>{previewUrl("editUrl")}</dd></div>}
                    </dl>
                  )}
                  {endpointSettings.mode === "base_url" ? (
                    <label className="grid gap-1.5">
                      <span className="text-xs font-medium text-muted">{t("settings.endpoint")}</span>
                      <input
                        type="text"
                        value={endpointSettings.base_url}
                        aria-label={t("settings.endpoint")}
                        aria-invalid={invalidBaseUrl}
                        aria-describedby={invalidBaseUrl ? "provider-base-url-error" : undefined}
                        onChange={(e) => onProviderBaseUrlChange(e.target.value)}
                        placeholder={defaultBaseUrlForModel(imageModel)}
                        className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
                      />
                      {invalidBaseUrl && <span id="provider-base-url-error" className="text-xs text-error">{t("studio.settings.invalidEndpoint", { defaultValue: "Enter an HTTP or HTTPS URL." })}</span>}
                    </label>
                  ) : (
                    <div className="grid gap-2">
                      <label className="grid gap-1.5">
                        <span className="text-xs font-medium text-muted">{t("settings.generationUrl")}</span>
                        <input
                          type="text"
                          value={endpointSettings.generation_url}
                        aria-invalid={invalidGenerationUrl}
                        aria-describedby={invalidGenerationUrl ? "provider-generation-url-error" : undefined}
                          onChange={(e) => onProviderGenerationUrlChange(e.target.value)}
                          placeholder={defaultGenerationUrlForModel(imageModel)}
                          className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
                        />
                      {invalidGenerationUrl && <span id="provider-generation-url-error" className="text-xs text-error">{t("studio.settings.invalidEndpoint", { defaultValue: "Enter an HTTP or HTTPS URL." })}</span>}
                      </label>
                      {modelSupportsEdit(imageModel) && !usesSharedEditEndpoint(imageModel) && (
                        <label className="grid gap-1.5">
                          <span className="text-xs font-medium text-muted">{t("settings.editUrl")}</span>
                          <input
                            type="text"
                            value={endpointSettings.edit_url}
                        aria-invalid={invalidEditUrl}
                        aria-describedby={invalidEditUrl ? "provider-edit-url-error" : undefined}
                            onChange={(e) => onProviderEditUrlChange(e.target.value)}
                            placeholder={defaultEditUrlForModel(imageModel)}
                            className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
                          />
                      {invalidEditUrl && <span id="provider-edit-url-error" className="text-xs text-error">{t("studio.settings.invalidEndpoint", { defaultValue: "Enter an HTTP or HTTPS URL." })}</span>}
                        </label>
                      )}
                    </div>
                  )}
                </div>

                <ProviderDiagnostics model={imageModel} profile={selectedProvider} dirty={providerDirty} />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                  <p className="text-xs text-muted">
                    {selectedProviderIsActive
                      ? `${selectedProvider.name} · ${t("settings.activeProvider")}`
                      : `${selectedProvider.name} · ${t("settings.providers")}`}
                  </p>
                  <div className="flex flex-wrap justify-end gap-2">
                    {selectedProvider.id !== providerState.active_provider_id && (
                      <motion.button
                        aria-label={t("settings.activateProvider")}
                        title={t("settings.activateProvider")}
                        type="button"
                        onClick={() => onSetActiveProvider(selectedProvider.id)}
                        className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary/20 bg-surface px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50 font-medium text-foreground transition-colors hover:border-primary/35 hover:bg-subtle lg:min-w-[104px]"
                      >
                        <Check size={17} aria-hidden="true" />
                        <span className="whitespace-nowrap">{t("settings.activateProvider")}</span>
                      </motion.button>
                    )}
                    <motion.button
                      aria-label={t(providerSaved ? "settings.saved" : "settings.saveProvider")}
                      title={t(providerSaved ? "settings.saved" : "settings.saveProvider")}
                      type="button"
                      onClick={onSaveProvider}
                      disabled={invalidProvider}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary/20 bg-surface px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50 font-medium text-foreground transition-colors hover:border-primary/35 hover:bg-subtle lg:min-w-[104px]"
                    >
                      {providerSaved ? <Check size={17} aria-hidden="true" /> : <Save size={17} aria-hidden="true" />}
                      <span className="whitespace-nowrap">{t(providerSaved ? "settings.saved" : "settings.saveProvider")}</span>
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.cancelEdit")}
                      title={t("settings.cancelEdit")}
                      type="button"
                      onClick={onCancelProviderEdit}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-4 text-sm font-medium text-muted transition-colors hover:border-border hover:text-foreground lg:min-w-[104px]"
                    >
                      <X size={17} aria-hidden="true" />
                      <span className="whitespace-nowrap">{t("settings.cancelEdit")}</span>
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.deleteProvider")}
                      title={t("settings.deleteProvider")}
                      type="button"
                      onClick={() => onDeleteProvider(selectedProvider.id)}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-error/20 bg-surface px-4 text-sm font-medium text-error transition-colors hover:border-error/30 hover:bg-subtle"
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </motion.button>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </fieldset>
        </motion.div>

        <LlmConfigSection />
      </motion.section>
    </motion.div>
  );
}
