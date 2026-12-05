import { Check, CircleCheck, Eye, EyeOff, KeyRound, Plus, Save, Sparkles, SquarePen, ToggleLeft, ToggleRight, Trash2, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useTranslation } from "react-i18next";

import type { LlmConfig } from "../../types";
import {
  designLlmSelectionQuery,
  useLlmConfigsQuery,
  useSaveLlmConfigsMutation,
} from "../../features/llm/queries";
import { LlmModelField } from "./LlmModelField";
import { DesignLlmSettings } from "./DesignLlmSettings";
import ConfirmDialog from "../common/ConfirmDialog";
import {
  createDefaultLlmConfig,
  llmProtocols, llmProtocolIds,
  defaultBaseUrlForProtocol,
} from "../../lib/llmConfigDefaults";
import { canEnableLlmConfig } from "../../lib/llmConfigRules";



function assignedRoleLabel(modeling: boolean, layout: boolean) {
  if (modeling && layout) return "settings.llm.assignedBoth";
  if (modeling) return "settings.llm.assignedModeling";
  if (layout) return "settings.llm.assignedLayout";
  return null;
}

// ── Inline edit / create form ──────────────────────────────────────────────────

interface ConfigFormProps {
  config: LlmConfig;
  showKey: boolean;
  onToggleShowKey: () => void;
  onChange: (config: LlmConfig) => void;
}

function ConfigForm({
  config,
  showKey,
  onToggleShowKey,
  onChange,
}: ConfigFormProps) {
  const { t } = useTranslation();
  const displayKey = config.api_key ?? "";

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.18 }}
      className="overflow-hidden"
    >
      <div className="grid gap-3">
        <div className="grid gap-2 sm:grid-cols-2">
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

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formApiKey")}
            </span>
            <div className="relative min-w-0">
              <input
                type={showKey ? "text" : "password"}
                value={displayKey}
                onChange={(e) =>
                  onChange({ ...config, api_key: e.target.value, credential_update: undefined })
                }
                onBlur={() => {
                  if (showKey) onToggleShowKey();
                }}
                placeholder={config.api_key_configured ? t("credentials.keepPlaceholder") : "sk-..."}
                className="studio-input focus-ring h-9 w-full rounded-lg px-3 pr-9 text-sm placeholder:text-muted"
              />
              <button
                type="button"
                onClick={onToggleShowKey}
                title={
                  showKey
                    ? t("settings.llm.hideKey")
                    : t("settings.llm.showKey")
                }
                aria-label={
                  showKey
                    ? t("settings.llm.hideKey")
                    : t("settings.llm.showKey")
                }
                className="absolute right-0.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-muted"
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            <span className="text-xs text-muted">{t(config.api_key_configured || displayKey ? "credentials.localHint" : "credentials.missingKeyHint")}</span>
            {config.api_key_configured && (
              <IconButton
                icon={KeyRound}
                label={t(
                  config.credential_update?.action === "clear"
                    ? "credentials.clearPending"
                    : "credentials.clear",
                )}
                onClick={() => onChange({ ...config, api_key: "", credential_update: { action: "clear" } })}
                className="focus-ring min-h-8 justify-self-start text-xs text-error"
              />
            )}
          </label>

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
  const modeling = useQuery(designLlmSelectionQuery("modeling"));
  const layout = useQuery(designLlmSelectionQuery("layout"));

  const [configs, setConfigs] = useState<LlmConfig[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [showKeys, setShowKeys] = useState<Set<string>>(new Set());
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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
      setConfigs(updated.map(c => ({ ...c, api_key: "", credential_update: undefined })));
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
    if (await doSave(updated)) setShowNewForm(false);
  }

  function handleEdit(id: string) {
    setEditingId(id);
    setShowNewForm(false);
  }

  function handleCancelEdit() {
    setEditingId(null);
    setShowKeys(new Set());
  }

  async function handleSaveEdit(updatedConfig: LlmConfig) {
    const updated = configs.map((c) =>
      c.id === updatedConfig.id ? updatedConfig : c,
    );
    if (!(await doSave(updated, true))) return;
    setEditingId(null);
    setShowKeys((prev) => {
      const next = new Set(prev);
      next.delete(updatedConfig.id);
      return next;
    });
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
    setShowKeys(new Set());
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
      setConfigs(updated.map(c => ({ ...c, api_key: "", credential_update: undefined })));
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

  function toggleShowKey(id: string) {
    setShowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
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
        <h3 className="text-base font-semibold leading-tight text-foreground">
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
              const assigned = assignedRoleLabel(
                modeling.data === config.id && serverConfigs?.find((c) => c.id === config.id)?.capability === "multimodal",
                layout.data === config.id,
              );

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
                    {assigned && <span className="font-medium text-foreground">{t(assigned)}</span>}
                  </span>
                </div>
              );
            })}
          </section>

          <section className="min-w-0">
            {showNewForm ? (
              <NewConfigForm
                showKey={false}
                onToggleShowKey={() => {}}
                onSave={handleCreate}
                onCancel={handleCancelNew}
              />
            ) : selectedConfig ? (
              <div className="space-y-3">
                <ConfigForm
                  config={selectedConfig}
                  showKey={showKeys.has(selectedConfig.id)}
                  onToggleShowKey={() => toggleShowKey(selectedConfig.id)}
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
                      )}
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.llm.saveConfig")}
                      title={t("settings.llm.saveConfig")}
                      type="button"
                      onClick={() => handleSaveEdit(selectedConfig)}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/20 bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:border-accent/35 hover:bg-subtle lg:min-w-[104px]"
                    >
                      <Save size={17} aria-hidden="true" />
                    </motion.button>
                    <motion.button
                      aria-label={t("settings.cancelEdit")}
                      title={t("settings.cancelEdit")}
                      type="button"
                      onClick={handleCancelEdit}
                      className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-4 text-sm font-medium text-muted transition-colors hover:border-border hover:text-foreground lg:min-w-[104px]"
                    >
                      <X size={17} aria-hidden="true" />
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
      <DesignLlmSettings configs={serverConfigs ?? []} loading={isLoading || isError || saveMutation.isPending} />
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
  showKey: boolean;
  onToggleShowKey: () => void;
  onSave: (config: LlmConfig) => void;
  onCancel: () => void;
}

function NewConfigForm({ onSave, onCancel }: NewConfigFormProps) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<LlmConfig>(createDefaultLlmConfig());
  const [showKey, setShowKey] = useState(false);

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

        <div className="grid gap-2 sm:grid-cols-2">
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

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted">
              {t("settings.llm.formApiKey")}
            </span>
            <div className="relative min-w-0">
              <input
                type={showKey ? "text" : "password"}
                value={displayKey}
                onChange={(e) =>
                  setConfig({ ...config, api_key: e.target.value, credential_update: undefined })
                }
                onBlur={() => {
                  if (showKey) setShowKey(false);
                }}
                placeholder={config.api_key_configured ? t("credentials.keepPlaceholder") : "sk-..."}
                className="studio-input focus-ring h-9 w-full rounded-lg px-3 pr-9 text-sm placeholder:text-muted"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                title={
                  showKey
                    ? t("settings.llm.hideKey")
                    : t("settings.llm.showKey")
                }
                aria-label={
                  showKey
                    ? t("settings.llm.hideKey")
                    : t("settings.llm.showKey")
                }
                className="absolute right-0.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-muted"
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            <span className="text-xs text-muted">{t("credentials.localHint")}</span>
          </label>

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
