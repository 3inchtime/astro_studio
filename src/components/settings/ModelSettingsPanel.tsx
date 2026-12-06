import { Check, Circle, CircleCheck, Eye, EyeOff, Globe, KeyRound, Plus, RotateCcw, Route, Save, SquarePen, Trash2, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { motion } from "framer-motion";

import type { TFunction } from "i18next";
import type {
  EndpointMode,
  ImageModel,
  ModelProviderProfilesState,
} from "../../types";
import { IMAGE_MODEL_CATALOG } from "../../lib/modelCatalog";
import {
  defaultBaseUrlForModel,
  defaultEditUrlForModel,
  defaultGenerationUrlForModel,
  modelSupportsEdit,
  usesSharedEditEndpoint,
} from "../../lib/settingsEndpoints";
import { cardVariants, sectionVariants } from "./settingsMotion";
import { ProviderDiagnostics } from "./ProviderDiagnostics";
import { LlmConfigSection } from "./LlmConfigSection";

interface ModelSettingsPanelProps {
  t: TFunction;
  imageModel: ImageModel;
  modelSaved: boolean;
  showKey: boolean;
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
  onShowKeyChange: (showKey: boolean) => void;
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



export function ModelSettingsPanel({
  t,
  imageModel,
  modelSaved,
  showKey,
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
  onShowKeyChange,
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
  const modelPicker = (
    <div className="settings-model-picker">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{t("settings.imageGenerationConfig")}</h3>
        <IconButton
          icon={modelSaved ? Check : Save}
          label={t(modelSaved ? "settings.saved" : "settings.saveModel")}
          onClick={onSaveModel}
          className="studio-control focus-ring studio-button"
        />
      </div>
      <div className="settings-model-list" role="group" aria-label={t("settings.imageGenerationConfig")}>
        {IMAGE_MODEL_CATALOG.map((entry) => (
          <div key={entry.id} className="settings-model-choice relative" data-selected={imageModel === entry.id}>
            <span>{entry.label}</span>
            <IconButton
              icon={imageModel === entry.id ? CircleCheck : Circle}
              label={entry.label}
              aria-pressed={imageModel === entry.id}
              onClick={() => onSelectImageModel(entry.id)}
              className="settings-row-action"
            />
          </div>
        ))}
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
  const endpointSettings = selectedProvider.endpoint_settings;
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
                <div className="space-y-2">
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
                      <div className="relative min-w-0">
                        <input id="provider-api-key" type={showKey ? "text" : "password"} value={displayKey}
                          aria-describedby="provider-key-help" onChange={(e) => onProviderApiKeyChange(e.target.value)}
                          placeholder={selectedProvider.api_key_configured ? t("credentials.keepPlaceholder") : t("settings.apiKeyPlaceholder")}
                          className="studio-input focus-ring h-10 w-full rounded-lg px-3 pr-10 text-sm placeholder:text-muted" />
                        <button type="button" onClick={() => onShowKeyChange(!showKey)}
                          title={showKey ? t("settings.hideKey") : t("settings.showKey")}
                          aria-label={showKey ? t("settings.hideKey") : t("settings.showKey")}
                          className="absolute right-0.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:bg-subtle">
                          {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>
                    <div className="text-xs text-error">
                      {invalidName && <span id="provider-name-error" role="alert">{t("studio.settings.nameRequired", { defaultValue: "Enter a provider name." })}</span>}
                    </div>
                    <div className="settings-credential-help flex items-start gap-2">
                      <p id="provider-key-help" className="flex-1 text-xs leading-relaxed text-muted">{t(selectedProvider.api_key_configured || displayKey ? "credentials.localHint" : "credentials.missingKeyHint")}</p>
                      {selectedProvider.api_key_configured && (
                        <IconButton icon={KeyRound}
                          label={t(selectedProvider.credential_update?.action === "clear" ? "credentials.clearPending" : "credentials.clear")}
                          onClick={onProviderApiKeyClear} className="focus-ring text-error" />
                      )}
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
                      <IconButton
                        aria-pressed={endpointSettings.mode === mode}
                        icon={mode === "base_url" ? Globe : Route}
                        label={t(mode === "base_url" ? "settings.endpointBaseUrlMode" : "settings.endpointFullUrlMode")}
                        key={mode}
                        onClick={() => onProviderEndpointModeChange(mode)}
                        className={`min-h-10 rounded-[8px] px-3 py-2 text-xs font-medium transition-colors ${
                          endpointSettings.mode === mode
                            ? "bg-subtle text-foreground "
                            : "text-muted hover:text-foreground"
                        }`}
                      />
                    ))}
                  </div>

                  <p className="text-xs leading-relaxed text-muted">{t(endpointSettings.mode === "base_url" ? "settings.endpointBaseUrlMode" : "settings.endpointFullUrlMode")}</p>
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
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.cancelEdit")}
                      title={t("settings.cancelEdit")}
                      type="button"
                      onClick={onCancelProviderEdit}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-4 text-sm font-medium text-muted transition-colors hover:border-border hover:text-foreground lg:min-w-[104px]"
                    >
                      <X size={17} aria-hidden="true" />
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
