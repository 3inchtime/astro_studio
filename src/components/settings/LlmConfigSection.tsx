import { Check, CircleCheck, Plus, Save, Sparkles, SquarePen, ToggleLeft, ToggleRight, Trash2, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import type { LlmConfig } from "../../types";
import {
  useLlmConfigsQuery,
  useSaveLlmConfigsMutation,
} from "../../features/llm/queries";
import { LlmModelField } from "./LlmModelField";
import { CredentialInput } from "./CredentialInput";
import { revealLlmApiKey } from "../../features/llm/commands";
import ConfirmDialog from "../common/ConfirmDialog";
import {
  createDefaultLlmConfig,
  llmProtocols, llmProtocolIds,
  defaultBaseUrlForProtocol,
} from "../../lib/llmConfigDefaults";
import { credentialDraft, credentialWrite } from "../../lib/credentialDraft";
import { canEnableLlmConfig } from "../../lib/llmConfigRules";



function committedConfig(config: LlmConfig): LlmConfig {
  const update = credentialWrite(config).credential_update;
  const configured = update.action === "keep" ? config.api_key_configured : update.action === "replace";
  return { ...credentialDraft(config), api_key_configured: configured, api_key_masked: configured ? "••••••••" : null };
}

// ── Inline edit / create form ──────────────────────────────────────────────────

interface ConfigFormProps {
  config: LlmConfig;
  onChange: (config: LlmConfig) => void;
}

function ConfigForm({
  config,
  onChange,
}: ConfigFormProps) {
  const { t } = useTranslation();
  const displayKey = config.api_key ?? "";
  const hasSavedKey = config.api_key_configured && config.credential_update?.action !== "clear";

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.18 }}
      className="overflow-hidden"
    >
      <div className="grid gap-3">
        <div className="grid items-start gap-2 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formName")}
            </span>
            <input
              type="text"
              value={config.name}
              onChange={(e) => onChange({ ...config, name: e.target.value })}
              placeholder="e.g. GPT-4o"
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
            />
          </label>

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formProtocol")}
            </span>
            <select
              value={config.protocol}
              onChange={(e) => {
                const next = e.target.value as LlmConfig["protocol"];
                onChange({
                  ...config,
                  protocol: next,
                  base_url: defaultBaseUrlForProtocol(next),
                });
              }}
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm"
            >
              {llmProtocolIds.map((protocol) => (
                <option key={protocol} value={protocol}>{t(llmProtocols[protocol].i18nKey)}</option>
              ))}
            </select>
          </label>

          <LlmModelField config={config} onChange={onChange} />

          <div className="grid content-start gap-1.5">
            <label htmlFor="llm-api-key" className="text-xs font-medium text-muted">{t("settings.llm.formApiKey")}</label>
            <CredentialInput id="llm-api-key" llm draft={displayKey} placeholder="sk-..."
              key={config.id}
              savedMask={hasSavedKey ? config.api_key_masked || "••••••••" : null}
              reveal={() => revealLlmApiKey(config.id)}
              onChange={api_key => onChange({ ...config, api_key, credential_update: undefined })}
              onClear={() => onChange({ ...config, api_key: "", credential_update: { action: "clear" } })}
              describedBy="llm-key-status" />
            <span id="llm-key-status" aria-live="polite" className="text-xs text-muted">
              {t(config.credential_update?.action === "clear" ? "credentials.clearPending"
                : hasSavedKey ? "credentials.configured" : displayKey ? "credentials.localHint" : "credentials.missingKeyHint")}
            </span>
          </div>

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formBaseUrl")}
            </span>
            <input
              type="text"
              value={config.base_url}
              onChange={(e) =>
                onChange({ ...config, base_url: e.target.value })
              }
              placeholder={defaultBaseUrlForProtocol(config.protocol)}
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
            />
          </label>

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formCapability")}
            </span>
            <select
              value={config.capability}
              onChange={(e) =>
                onChange({
                  ...config,
                  capability: e.target.value as LlmConfig["capability"],
                })
              }
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm"
            >
              <option value="text">{t("settings.llm.capabilityText")}</option>
              <option value="multimodal">
                {t("settings.llm.capabilityMultimodal")}
              </option>
            </select>
          </label>
        </div>
      </div>
    </motion.div>
  );
}

// ── Single config card (collapsed) ─────────────────────────────────────────────

// ── Section ────────────────────────────────────────────────────────────────────

export function LlmConfigSection() {
  const { t } = useTranslation();
  const { data: serverConfigs, isLoading, isError } = useLlmConfigsQuery();
  const saveMutation = useSaveLlmConfigsMutation();

  const [configs, setConfigs] = useState<LlmConfig[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (window.location.hash === "#llm-services") heading.current?.focus();
  }, []);

  // Sync server configs to local state when loaded
  useEffect(() => {
    if (serverConfigs) {
      setConfigs(serverConfigs);
      setEditingId((current) => current ?? serverConfigs[0]?.id ?? null);
    }
  }, [serverConfigs]);

  // ── Helpers ────────────────────────────────────────────────────────────────

  async function doSave(updated: LlmConfig[], preserveDraft = false) {
    const previousConfigs = configs;
    setSaveError(null);
    try {
      setConfigs(updated);
      await saveMutation.mutateAsync(updated);
      setConfigs(updated.map(committedConfig));
      return true;
    } catch {
      setSaveError(t("settings.llm.saveError"));
      if (!preserveDraft) setConfigs(previousConfigs);
      return false;
    }
  }

  function handleAdd() {
    setShowNewForm(true);
    setEditingId(null);
  }

  function handleCancelNew() {
    setShowNewForm(false);
  }

  async function handleCreate(newConfig: LlmConfig) {
    const updated = [
      ...configs.filter((config) => config.id !== newConfig.id),
      newConfig,
    ];
    if (await doSave(updated)) {
      setEditingId(newConfig.id);
      setShowNewForm(false);
    }
  }

  function handleEdit(id: string) {
    setEditingId(id);
    setShowNewForm(false);
  }

  function handleCancelEdit() {
    if (serverConfigs) setConfigs(serverConfigs);
    setEditingId(null);
  }

  async function handleSaveEdit(updatedConfig: LlmConfig) {
    const updated = configs.map((c) =>
      c.id === updatedConfig.id ? updatedConfig : c,
    );
    await doSave(updated, true);
  }

  async function handleToggleEnable(id: string) {
    const target = configs.find((config) => config.id === id);
    if (!target) return;

    if (!target.enabled) {
      const canEnable = canEnableLlmConfig(configs, id);
      if (!canEnable.ok) {
        setSaveError(
          canEnable.reason === "text_limit"
            ? t("settings.llm.enableTextLimit")
            : canEnable.reason === "multimodal_limit"
              ? t("settings.llm.enableMultimodalLimit")
              : t("settings.llm.enableCombinationLimit"),
        );
        return;
      }
    }

    const updated = configs.map((config) =>
      config.id === id ? { ...config, enabled: !target.enabled } : config,
    );
    if (!(await doSave(updated))) return;
    setEditingId(null);
  }

  function handleDeleteRequest(id: string) {
    setDeleteTargetId(id);
  }

  async function handleConfirmDelete() {
    if (!deleteTargetId) return;
    const target = configs.find((c) => c.id === deleteTargetId);
    if (!target) {
      setDeleteTargetId(null);
      return;
    }

    setDeleteLoading(true);
    setDeleteError(null);

    const updated = configs.filter((c) => c.id !== deleteTargetId);
    setSaveError(null);
    try {
      setConfigs(updated);
      await saveMutation.mutateAsync(updated);
      setConfigs(updated.map(committedConfig));
      if (editingId === deleteTargetId) setEditingId(null);
      setDeleteTargetId(null);
    } catch {
      setDeleteError(t("settings.llm.saveError"));
      if (serverConfigs) {
        setConfigs(serverConfigs);
      }
    } finally {
      setDeleteLoading(false);
    }
  }

  function handleCancelDelete() {
    setDeleteTargetId(null);
    setDeleteError(null);
  }

  function handleDelete(id: string) {
    const config = configs.find((c) => c.id === id);
    if (!config) return;
    handleDeleteRequest(id);
  }

  function updateEditingConfig(patch: LlmConfig) {
    setConfigs((prev) => prev.map((c) => (c.id === patch.id ? patch : c)));
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const hasConfigs = configs.length > 0;
  const editingConfig = editingId
    ? configs.find((c) => c.id === editingId)
    : null;
  const selectedConfig = editingConfig ?? configs[0] ?? null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 10 }}
      transition={{ duration: 0.18 }}
      className="pt-2"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 ref={heading} tabIndex={-1} id="llm-services" className="text-base font-semibold leading-tight text-foreground">
          {t("settings.llm.servicesHeading")}
        </h3>
        <IconButton
          icon={Plus}
          label={t("settings.addOptimizationService")}
          onClick={handleAdd}
          disabled={saveMutation.isPending}
          className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary/20 bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:border-primary/35 hover:bg-subtle"
        />
      </div>

      {saveMutation.isPending ? (
        <p role="status" className="mb-3 text-sm text-muted">
          {t("studio.settings.saving", { defaultValue: "Saving changes…" })}
        </p>
      ) : null}
      {saveError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-error/20 bg-surface px-4 py-3 text-xs text-error"
        >
          {saveError}
        </div>
      )}

      <fieldset
        disabled={saveMutation.isPending}
        aria-busy={saveMutation.isPending}
        className="min-w-0 border-0 p-0"
      >
        <div className="settings-provider-layout">
          <section className="space-y-3 xl:border-r xl:border-border-subtle xl:pr-4">
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                {t("settings.llm.savedServices")}
              </h4>
            </div>

            {isLoading && (
              <div className="rounded-lg border border-border-subtle bg-surface px-3 py-6 text-center text-xs text-muted">
                {t("settings.llm.loading")}
              </div>
            )}

            {isError && (
              <div className="rounded-lg border border-error/20 bg-surface px-3 py-3 text-xs text-error">
                {t("settings.llm.loadError")}
              </div>
            )}

            {!isLoading && !isError && !hasConfigs && !showNewForm && (
              <div className="rounded-lg border border-dashed border-border-subtle bg-surface px-3 py-6 text-center">
                <Sparkles
                  size={18}
                  className="mx-auto text-muted"
                  strokeWidth={1.5}
                />
                <p className="mt-2 text-xs text-muted">
                  {t("settings.llm.emptyTitle")}
                </p>
              </div>
            )}

            {configs.map((config) => {
              const selected = config.id === selectedConfig?.id && !showNewForm;
              const statusId = `llm-service-status-${config.id}`;
              const nameId = `llm-service-name-${config.id}`;
              return (
                <div
                  key={config.id}
                  className={`relative w-full rounded-lg border p-3 pe-12 text-left transition-colors ${
                    selected ? "border-primary bg-surface" : "border-border-subtle bg-surface hover:bg-subtle/25"
                  }`}
                >
                  <IconButton
                    label={config.name || t("settings.llm.untitled")}
                    icon={selected ? CircleCheck : SquarePen}
                    disabled={saveMutation.isPending}
                    aria-labelledby={nameId}
                    aria-describedby={statusId}
                    aria-pressed={selected}
                    onClick={() => handleEdit(config.id)}
                    className="settings-row-action float-end -me-10"
                  />
                  <span id={nameId} className="block truncate text-xs font-semibold text-foreground">
                    {config.name || t("settings.llm.untitled")}
                  </span>
                  <span className="mt-1 block truncate text-xs text-muted">
                    {t(llmProtocols[config.protocol].i18nKey)} · {config.model || t("settings.llm.noModel")}
                  </span>
                  <span id={statusId} className="mt-2 grid gap-1 text-xs">
                    <span className={config.enabled ? "text-success" : "text-muted"}>
                      {t(config.enabled ? "settings.llm.optimizerOn" : "settings.llm.optimizerOff")}
                    </span>
                  </span>
                </div>
              );
            })}
          </section>

          <section className="min-w-0">
            {showNewForm ? (
              <NewConfigForm
                onSave={handleCreate}
                onCancel={handleCancelNew}
              />
            ) : selectedConfig ? (
              <div className="space-y-3">
                <ConfigForm
                  config={selectedConfig}
                  onChange={updateEditingConfig}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                  <p className="text-xs text-muted">
                    {selectedConfig.name || t("settings.llm.untitled")} ·{" "}
                    {t(llmProtocols[selectedConfig.protocol].i18nKey)}
                  </p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <motion.button
                      aria-label={
                        selectedConfig.enabled
                          ? t("settings.llm.disableOptimizer")
                          : t("settings.llm.enableOptimizer")
                      }
                      title={
                        selectedConfig.enabled
                          ? t("settings.llm.disableOptimizer")
                          : t("settings.llm.enableOptimizer")
                      }
                      type="button"
                      onClick={() => handleToggleEnable(selectedConfig.id)}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/20 bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:border-accent/35 hover:bg-subtle lg:min-w-[104px]"
                    >
                      {selectedConfig.enabled ? (
                        <ToggleRight size={17} aria-hidden="true" />
                      ) : (
                        <ToggleLeft size={17} aria-hidden="true" />
                      )}{t(selectedConfig.enabled ? "settings.llm.optimizerOn" : "settings.llm.optimizerOff")}
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.llm.saveConfig")}
                      title={t("settings.llm.saveConfig")}
                      type="button"
                      onClick={() => handleSaveEdit(selectedConfig)}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/20 bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:border-accent/35 hover:bg-subtle lg:min-w-[104px]"
                    >
                      <Save size={17} aria-hidden="true" />{t("settings.llm.saveConfig")}
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.cancelEdit")}
                      title={t("settings.cancelEdit")}
                      type="button"
                      onClick={handleCancelEdit}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-4 text-sm font-medium text-muted transition-colors hover:border-border hover:text-foreground lg:min-w-[104px]"
                    >
                      <X size={17} aria-hidden="true" />{t("settings.cancelEdit")}
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.llm.deleteTitle")}
                      title={t("settings.llm.deleteTitle")}
                      type="button"
                      onClick={() => handleDelete(selectedConfig.id)}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-error/20 bg-surface px-4 text-sm font-medium text-error transition-colors hover:border-error/30 hover:bg-subtle"
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </motion.button>
                  </div>
                </div>


              </div>
            ) : (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-[12px] border border-dashed border-border-subtle bg-surface text-center">
                <Sparkles size={22} className="text-muted" strokeWidth={1.5} />
                <p className="mt-3 text-xs text-muted">
                  {t("settings.llm.emptyHint")}
                </p>
              </div>
            )}
          </section>
        </div>
      </fieldset>
      <ConfirmDialog
        open={deleteTargetId !== null}
        title={
          deleteTargetId
            ? t("settings.llm.deleteConfirm", {
                name:
                  configs.find((config) => config.id === deleteTargetId)
                    ?.name || t("settings.llm.untitled"),
              })
            : t("settings.llm.deleteTitle")
        }
        confirmLabel={t("settings.llm.deleteTitle")}
        cancelLabel={t("settings.cancelEdit")}
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
        loading={deleteLoading}
        error={deleteError}
      />
    </motion.div>
  );
}

// ── New config form (standalone, not attached to existing cards) ───────────────

interface NewConfigFormProps {
  onSave: (config: LlmConfig) => void;
  onCancel: () => void;
}

function NewConfigForm({ onSave, onCancel }: NewConfigFormProps) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<LlmConfig>(createDefaultLlmConfig());

  const displayKey = config.api_key ?? "";

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.18 }}
      className="overflow-hidden"
    >
      <div className="rounded-[12px] border border-primary/20 bg-surface p-4">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-xs font-semibold text-foreground">
            {t("settings.llm.newTitle")}
          </span>
          <span className="rounded-[6px] border border-primary/15 bg-surface px-1.5 py-0.5 text-xs font-medium text-primary">
            {t("settings.llm.newBadge")}
          </span>
        </div>

        <div className="grid items-start gap-2 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formName")}
            </span>
            <input
              type="text"
              value={config.name}
              onChange={(e) => setConfig({ ...config, name: e.target.value })}
              placeholder="e.g. GPT-4o"
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
            />
          </label>

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formProtocol")}
            </span>
            <select
              value={config.protocol}
              onChange={(e) => {
                const next = e.target.value as LlmConfig["protocol"];
                setConfig({
                  ...config,
                  protocol: next,
                  base_url: defaultBaseUrlForProtocol(next),
                });
              }}
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm"
            >
              {llmProtocolIds.map((protocol) => (
                <option key={protocol} value={protocol}>{t(llmProtocols[protocol].i18nKey)}</option>
              ))}
            </select>
          </label>

          <LlmModelField config={config} onChange={setConfig} />

          <div className="grid content-start gap-1.5">
            <label htmlFor="new-llm-api-key" className="text-xs font-medium text-muted">{t("settings.llm.formApiKey")}</label>
            <CredentialInput id="new-llm-api-key" llm draft={displayKey} placeholder="sk-..."
              onChange={api_key => setConfig({ ...config, api_key })} />
            <span className="text-xs text-muted">{t("credentials.localHint")}</span>
          </div>

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formBaseUrl")}
            </span>
            <input
              type="text"
              value={config.base_url}
              onChange={(e) =>
                setConfig({ ...config, base_url: e.target.value })
              }
              placeholder={defaultBaseUrlForProtocol(config.protocol)}
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
            />
          </label>

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formCapability")}
            </span>
            <select
              value={config.capability}
              onChange={(e) =>
                setConfig({
                  ...config,
                  capability: e.target.value as LlmConfig["capability"],
                })
              }
              className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm"
            >
              <option value="text">{t("settings.llm.capabilityText")}</option>
              <option value="multimodal">
                {t("settings.llm.capabilityMultimodal")}
              </option>
            </select>
          </label>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 mt-3 pt-3 border-t border-border-subtle">
          <motion.button
            aria-label={t("settings.llm.cancel")}
            title={t("settings.llm.cancel")}
            type="button"
            onClick={onCancel}
            className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-sm font-medium text-muted transition-colors hover:border-border hover:text-foreground"
          >
            <X size={17} aria-hidden="true" />
          </motion.button>
          <motion.button
            aria-label={t("settings.llm.create")}
            title={t("settings.llm.create")}
            type="button"
            onClick={() => onSave(config)}
            className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/25 bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:border-accent/40 hover:bg-subtle"
          >
            <Check size={17} aria-hidden="true" />
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
}
