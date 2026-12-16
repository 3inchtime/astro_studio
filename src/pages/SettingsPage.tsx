import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Blocks, ScrollText, RotateCcw, SlidersHorizontal } from "lucide-react";
import { IconButton } from "../components/common/IconButton";
import { useEffect, useState, useRef } from "react";
import "./SettingsPage.css";
import { useNavigate, useLocation } from "react-router-dom";
import { IMAGE_MODEL_CATALOG } from "../lib/modelCatalog";
import { getDesktopVersion } from "../features/updates/commands";
import {
  getLogs,
  clearLogs,
  getLogSettings,
  saveLogSettings,
  readLogResponseFile,
  getTrashSettings,
  saveTrashSettings,
  getFontSize,
  getImageModel,
  saveFontSize,
  saveImageModel,
  getRuntimeLogs,
  onRuntimeLog,
  getModelProviderProfiles,
  saveModelProviderProfiles,
  createModelProviderProfile,
  deleteModelProviderProfile,
  setActiveModelProvider,
} from "../lib/api";

import { useTranslation } from "react-i18next";
import { useTheme } from "../hooks/useTheme";
import { useLayoutContext } from "../components/layout/AppLayout";
import type {
  AppFontSize,
  ImageModel,
  LogEntry,
  LogSettings,
  ModelProviderProfile,
  ModelProviderProfilesState,
  RuntimeLogEntry,
  TrashSettings,
} from "../types";
import { applyAppFontSize, getStoredAppFontSize } from "../lib/fontSize";
import { normalizeLanguage, type SupportedLanguage } from "../lib/languages";
import ConfirmDialog from "../components/common/ConfirmDialog";
import { GeneralSettingsPanel } from "../components/settings/GeneralSettingsPanel";
import { LogsPanel } from "../components/settings/LogsPanel";
import { ModelConfigTransfer } from "../components/settings/ModelConfigTransfer";
import { ModelSettingsPanel } from "../components/settings/ModelSettingsPanel";
import { ROUTES } from "../app/routes/contracts";
import { copyTextToClipboard, mergeRuntimeLogs } from "../lib/settingsLogs";
import {
  DEFAULT_PROVIDER_ID,
  NEW_PROVIDER_NAME,
  defaultProviderProfilesStateForModel,
  providerForState,
  updateProviderInState,
} from "../lib/modelProviderProfiles";

const DEFAULT_MODEL: ImageModel = "gpt-image-2";
const FONT_SIZE_LABEL_KEYS: Record<AppFontSize, string> = {
  small: "settings.fontSizeSmall",
  medium: "settings.fontSizeMedium",
  large: "settings.fontSizeLarge",
};

const SETTINGS_TABS = [
  {
    id: "general",
    icon: SlidersHorizontal,
    labelKey: "settings.general",
  },
  {
    id: "model",
    icon: Blocks,
    labelKey: "settings.modelConfig",
  },
  {
    id: "logs",
    icon: ScrollText,
    labelKey: "log.title",
  },
] as const;

function useSaveConfirmation() {
  // Each save starts a fresh display interval, including a second save while the first is visible.
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!revision) return;
    const timer = window.setTimeout(() => setRevision(0), 2000);
    return () => window.clearTimeout(timer);
  }, [revision]);
  const setVisible = (visible: boolean) => setRevision(previous => visible ? previous + 1 : 0);
  return [revision > 0, setVisible] as const;
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const routeQuery = new URLSearchParams(location.search);
  const requestedModel = IMAGE_MODEL_CATALOG.find(entry => entry.id === routeQuery.get("model"))?.id;
  const requestedProvider = routeQuery.get("provider");
  const returnTo = routeQuery.get("returnTo");
  const safeReturnTo = returnTo && (returnTo === "/generate" || returnTo.startsWith("/projects/") || returnTo.startsWith("/canvas?document=") || returnTo.startsWith("/modeling?document=")) ? returnTo : null;
  const { checkForUpdates, updateSupported } = useLayoutContext();
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saveSucceeded, setSaveSucceeded] = useState(false);
  const [savedProviderState, setSavedProviderState] = useState(() =>
    defaultProviderProfilesStateForModel(DEFAULT_MODEL),
  );
  const [savedImageModel, setSavedImageModel] = useState<ImageModel>(DEFAULT_MODEL);
  const [savedTrashDays, setSavedTrashDays] = useState(30);
  function clearSaveFeedback() {
    setSaveError(false);
    setSaveSucceeded(false);
    retrySettingsRef.current = null;
  }
  const retrySettingsRef = useRef<(() => Promise<void>) | null>(null);
  const settingsPendingRef = useRef(false);
  async function runSettingsAction(action: () => Promise<void>) {
    if (settingsPendingRef.current) return;
    settingsPendingRef.current = true;
    setSavingSettings(true);
    setSaveError(false);
    setSaveSucceeded(false);
    retrySettingsRef.current = action;
    try { await action(); retrySettingsRef.current = null; setSaveSucceeded(true); }
    catch { setSaveError(true); }
    finally { settingsPendingRef.current = false; setSavingSettings(false); }
  }
  const activeTab = SETTINGS_TABS.find(tab => tab.id === routeQuery.get("tab")) ?? SETTINGS_TABS[0];
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (activeTab.id === "general" && location.hash === "#trash-retention") {
      document.getElementById("trash-retention")?.focus();
    } else if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [activeTab.id, location.hash]);

  function selectSection(id: typeof activeTab.id) {
    if (id === activeTab.id) return;
    const search = new URLSearchParams(location.search);
    search.set("tab", id);
    navigate({ pathname: location.pathname, search: search.toString() }, { state: location.state });
  }
  const { theme, setTheme } = useTheme();

  // General settings state
  const [providerState, setProviderState] =
    useState<ModelProviderProfilesState>(() =>
      defaultProviderProfilesStateForModel(DEFAULT_MODEL),
    );
  const [selectedProviderId, setSelectedProviderId] =
    useState(DEFAULT_PROVIDER_ID);
  const [providerSaved, setProviderSaved] = useSaveConfirmation();
  const [imageModel, setImageModel] = useState<ImageModel>(requestedModel ?? DEFAULT_MODEL);
  const [providerLookupModel, setProviderLookupModel] = useState<ImageModel | null>(null);
  const [providerReadState, setProviderReadState] = useState<"loading" | "ready" | "error">("loading");
  const [importRevision, setImportRevision] = useState(0);
  const [providerRevision, setProviderRevision] = useState(0);
  const [modelSaved, setModelSaved] = useSaveConfirmation();
  const { t, i18n } = useTranslation();
  const [language, setLanguage] = useState<SupportedLanguage>(() =>
    normalizeLanguage(i18n.resolvedLanguage ?? i18n.language),
  );
  const [fontSize, setFontSize] = useState<AppFontSize>(getStoredAppFontSize());
  const [fontSizeSaved, setFontSizeSaved] = useSaveConfirmation();
  const [trashSettings, setTrashSettings] = useState<TrashSettings>({
    retention_days: 30,
  });
  const [trashSaved, setTrashSaved] = useSaveConfirmation();
  const [updateChecking, setUpdateChecking] = useState(false);
  const [appVersion, setAppVersion] = useState("");

  // Logs state
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [logsState, setLogsState] = useState<"loading" | "ready" | "error">("loading");
  const [logsRevision, setLogsRevision] = useState(0);
  const logRead = useRef(0);
  const detailRead = useRef(0);
  const [logPage, setLogPage] = useState(1);
  const [logType, setLogType] = useState("");
  const [logLevel, setLogLevel] = useState("");
  const [logSettings, setLogSettings] = useState<LogSettings>({
    enabled: true,
    retention_days: 7,
  });
  const [selectedLog, setSelectedLog] = useState<LogEntry | null>(null);
  const [responseContent, setResponseContent] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [runtimeLogs, setRuntimeLogs] = useState<RuntimeLogEntry[]>([]);
  const [autoScrollRuntimeLogs, setAutoScrollRuntimeLogs] = useState(true);
  const [copiedLogTarget, setCopiedLogTarget] = useState<
    "runtime" | "detail" | null
  >(null);
  const [clearLogsOpen, setClearLogsOpen] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);
  const runtimeLogsRef = useRef<HTMLDivElement | null>(null);
  const copiedResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imageModelRef = useRef(imageModel);
  const didUserSelectModelRef = useRef(!!requestedModel);

  const pageSize = 20;

  useEffect(() => {
    imageModelRef.current = imageModel;
  }, [imageModel]);

  useEffect(() => {
    getDesktopVersion()
      .then(setAppVersion)
      .catch(() => setAppVersion(""));
  }, []);

  useEffect(() => {
    let cancelled = false;

    getImageModel()
      .then((model) => {
        if (cancelled) return;
        setSavedImageModel(model);
        if (!didUserSelectModelRef.current) setImageModel(model);
      })
      .catch(() => {
        // Ignore persisted model load failures and keep catalog default.
      });

    getFontSize()
      .then((size) => {
        setFontSize(size);
        applyAppFontSize(size);
      })
      .catch(() => {
        const storedFontSize = getStoredAppFontSize();
        setFontSize(storedFontSize);
        applyAppFontSize(storedFontSize);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activeTab.id === "model") setProviderLookupModel(imageModel);
  }, [activeTab.id, imageModel]);

  useEffect(() => {
    if (!providerLookupModel) return;
    let cancelled = false;
    const modelAtLoadStart = providerLookupModel;
    setProviderReadState("loading");
    const defaultState = defaultProviderProfilesStateForModel(modelAtLoadStart);

    setProviderSaved(false);
    setProviderState(defaultState);
    setSavedProviderState(defaultState);
    setSelectedProviderId(defaultState.active_provider_id);

    getModelProviderProfiles(modelAtLoadStart)
      .then((state) => {
        if (cancelled || imageModelRef.current !== modelAtLoadStart) {
          return;
        }

        setProviderReadState("ready");
        setProviderState(state);
        setSavedProviderState(state);
        setSelectedProviderId(!importRevision && state.profiles.some(profile => profile.id === requestedProvider) ? requestedProvider! : state.active_provider_id);
      })
      .catch(() => {
        if (cancelled || imageModelRef.current !== modelAtLoadStart) {
          return;
        }

        setProviderReadState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [providerLookupModel, providerRevision, requestedProvider, importRevision]);

  useEffect(() => {
    getLogSettings().then(setLogSettings).catch(() => {});
    getTrashSettings().then((settings) => { setTrashSettings(settings); setSavedTrashDays(settings.retention_days); }).catch(() => {});
  }, []);

  useEffect(() => {
    setLanguage(normalizeLanguage(i18n.resolvedLanguage ?? i18n.language));
  }, [i18n.language, i18n.resolvedLanguage]);

  useEffect(() => {
    if (activeTab.id !== "logs") return;
    const request = ++logRead.current;
    setLogsState("loading");
    getLogs(logType || undefined, logLevel || undefined, logPage, pageSize)
      .then(result => {
        if (request !== logRead.current) return;
        setLogs(result.logs);
        setTotalLogs(result.total);
        setLogsState("ready");
      })
      .catch(() => {
        if (request === logRead.current) setLogsState("error");
      });
    return () => { logRead.current++; };
  }, [activeTab.id, logType, logLevel, logPage, logsRevision]);

  useEffect(() => {
    if (activeTab.id !== "logs") return;

    let cancelled = false;
    let unlisten: (() => void) | undefined;
    setStreamConnected(false);

    onRuntimeLog((entry) => {
      if (cancelled) return;
      setRuntimeLogs((current) => mergeRuntimeLogs(current, [entry]));
    })
      .then((dispose) => {
        if (cancelled) {
          dispose();
          return;
        }
        unlisten = dispose;
        setStreamConnected(true);
      })
      .catch(() => {
        unlisten = undefined;
      });

    getRuntimeLogs(200)
      .then((entries) => {
        if (cancelled) return;
        setRuntimeLogs((current) => mergeRuntimeLogs(current, entries));
      })
      .catch(() => {
        if (!cancelled) setRuntimeLogs([]);
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [activeTab]);

  useEffect(() => {
    if (!autoScrollRuntimeLogs || activeTab.id !== "logs") return;
    const container = runtimeLogsRef.current;
    if (!container) return;
    container.scrollTop = 0;
  }, [activeTab, autoScrollRuntimeLogs, runtimeLogs]);

  useEffect(() => {
    return () => {
      if (copiedResetRef.current) {
        clearTimeout(copiedResetRef.current);
      }
    };
  }, []);

  function handleLanguageChange(lang: SupportedLanguage) {
    void i18n.changeLanguage(lang);
    setLanguage(lang);
  }

  function updateSelectedProvider(
    update: (profile: ModelProviderProfile) => ModelProviderProfile,
  ) {
    clearSaveFeedback();
    setProviderState((currentState) => {
      if (!providerForState(currentState, selectedProviderId)) {
        return currentState;
      }

      return updateProviderInState(currentState, selectedProviderId, update);
    });
    setProviderSaved(false);
  }

  async function handleSaveProvider() {
    const modelAtSaveStart = imageModel;
    const stateAtSaveStart = providerState;
    const nextState = await saveModelProviderProfiles(
      modelAtSaveStart,
      stateAtSaveStart,
    );
    queryClient.setQueryData(["settings", "provider-profiles", modelAtSaveStart], nextState);
    if (imageModelRef.current !== modelAtSaveStart) {
      return;
    }

    setProviderState(nextState);
    setSavedProviderState(nextState);
    setSelectedProviderId(
      providerForState(nextState, selectedProviderId)
        ? selectedProviderId
        : nextState.active_provider_id,
    );
    setProviderSaved(true);
  }

  async function handleCreateProvider() {
    const modelAtCreateStart = imageModel;
    const stateAtCreateStart = providerState;
    const nextState = await createModelProviderProfile(
      modelAtCreateStart,
      NEW_PROVIDER_NAME,
    );
    queryClient.setQueryData(["settings", "provider-profiles", modelAtCreateStart], nextState);
    if (imageModelRef.current !== modelAtCreateStart) {
      return;
    }

    setProviderState(nextState);
    setSavedProviderState(nextState);
    const existingProviderIds = new Set(
      stateAtCreateStart.profiles.map((profile) => profile.id),
    );
    const createdProvider = nextState.profiles
      .filter((profile) => !existingProviderIds.has(profile.id))
      .slice(-1)[0];
    setSelectedProviderId(
      createdProvider?.id ??
        (providerForState(nextState, selectedProviderId)
          ? selectedProviderId
          : nextState.active_provider_id),
    );
    setProviderSaved(false);
  }

  async function handleDeleteProvider(providerId: string) {
    const modelAtDeleteStart = imageModel;
    const nextState = await deleteModelProviderProfile(
      modelAtDeleteStart,
      providerId,
    );
    queryClient.setQueryData(["settings", "provider-profiles", modelAtDeleteStart], nextState);
    if (imageModelRef.current !== modelAtDeleteStart) {
      return;
    }

    setProviderState(nextState);
    setSavedProviderState(nextState);
    setSelectedProviderId(
      providerForState(nextState, selectedProviderId)
        ? selectedProviderId
        : nextState.active_provider_id,
    );
  }

  async function handleSetActiveProvider(providerId: string) {
    const modelAtActivateStart = imageModel;
    const nextState = await setActiveModelProvider(
      modelAtActivateStart,
      providerId,
    );
    queryClient.setQueryData(["settings", "provider-profiles", modelAtActivateStart], nextState);
    if (imageModelRef.current !== modelAtActivateStart) {
      return;
    }

    setProviderState(nextState);
    setSavedProviderState(nextState);
    setSelectedProviderId(providerId);
    setProviderSaved(false);
  }

  async function handleSaveModel() {
    await saveImageModel(imageModel);
    setSavedImageModel(imageModel);
    setModelSaved(true);
  }

  async function handleCancelProviderEdit() {
    const modelAtCancelStart = imageModel;
    try {
      const state = await getModelProviderProfiles(modelAtCancelStart);
      if (imageModelRef.current !== modelAtCancelStart) return;
      setProviderState(state);
      setSavedProviderState(state);
      clearSaveFeedback();
      setSelectedProviderId(state.active_provider_id);
    } catch {
      // keep current state on failure
    }
  }

  function handleSelectImageModel(model: ImageModel) {
    clearSaveFeedback();
    didUserSelectModelRef.current = true;
    setImageModel(model);
    setModelSaved(false);
    setProviderSaved(false);
  }

  function handleImported(model: ImageModel) {
    handleSelectImageModel(model);
    setSavedImageModel(model);
    setProviderLookupModel(model);
    setProviderReadState("loading");
    setImportRevision(revision => revision + 1);
    queryClient.setQueryData(["settings", "image-model"], model);
    void queryClient.invalidateQueries({ queryKey: ["settings"] });
    void queryClient.invalidateQueries({ queryKey: ["llm-configs"] });
  }

  async function handleConfirmClearLogs() {
    setClearingLogs(true);
    try {
      await clearLogs(0);
      logRead.current++;
      detailRead.current++;
      setLogsState("ready");
      setLogs([]);
      setTotalLogs(0);
      setSelectedLog(null);
      setResponseContent(null);
      setLogPage(1);
      setClearLogsOpen(false);
    } catch {
      // Keep the dialog open so the user can retry.
    } finally {
      setClearingLogs(false);
    }
  }

  async function handleSaveRetention(days: number) {
    const newSettings = { ...logSettings, retention_days: days };
    await saveLogSettings(newSettings.enabled, newSettings.retention_days);
    setLogSettings(newSettings);
  }

  async function handleSaveTrashRetention() {
    await saveTrashSettings(trashSettings.retention_days);
    setSavedTrashDays(trashSettings.retention_days);
    setTrashSaved(true);
  }

  async function handleCheckUpdate() {
    if (updateSupported !== true) {
      return;
    }

    setUpdateChecking(true);
    try {
      const update = await checkForUpdates();
      if (!update) {
        alert(t("update.noUpdate"));
      }
    } catch (err) {
      alert(t("update.checkFailed"));
    } finally {
      setUpdateChecking(false);
    }
  }

  async function handleFontSizeChange(nextSize: AppFontSize) {
    setFontSize(nextSize);
    applyAppFontSize(nextSize);
    await saveFontSize(nextSize);
    setFontSizeSaved(true);
  }

  async function handleSelectLog(log: LogEntry) {
    const request = ++detailRead.current;
    setSelectedLog(log);
    setResponseContent(null);
    if (log.response_file) {
      try {
        const content = await readLogResponseFile(log.response_file);
        if (request === detailRead.current) setResponseContent(content);
      } catch {
        /* ignore */
      }
    }
  }

  async function handleCopyText(text: string, target: "runtime" | "detail") {
    if (!text.trim()) return;
    await copyTextToClipboard(text);
    setCopiedLogTarget(target);
    if (copiedResetRef.current) {
      clearTimeout(copiedResetRef.current);
    }
    copiedResetRef.current = setTimeout(() => setCopiedLogTarget(null), 1600);
  }

  const totalPages = Math.ceil(totalLogs / pageSize);
  const hasUnsavedChanges = activeTab.id === "model"
    ? imageModel !== savedImageModel || JSON.stringify(providerState) !== JSON.stringify(savedProviderState)
    : activeTab.id === "general" && trashSettings.retention_days !== savedTrashDays;

  return (
    <div className="studio-settings">
      <header className="settings-index">
        <div className="settings-title-group">
          <h1 className="settings-title">{t("settings.title")}</h1>
        </div>
          {safeReturnTo && (
            <IconButton
              icon={ArrowLeft}
              label={t("generate.returnToDraft")}
              onClick={() => navigate(safeReturnTo)}
              className="studio-control focus-ring min-h-9 rounded-lg px-3 text-body-sm"
            />
          )}
        <nav aria-label={t("settings.sections", { defaultValue: "Settings sections" })} className="settings-sections">
          {SETTINGS_TABS.map(({ id, icon: Icon, labelKey }) => (
            <button
              type="button"
              key={id}
              aria-label={t(labelKey)}
              title={t(labelKey)}
              aria-current={activeTab.id === id ? "page" : undefined}
              onClick={() => selectSection(id)}
              className="settings-section-link focus-ring"
            >
              <Icon size={16} aria-hidden="true" /><span>{t(labelKey)}</span>
            </button>
          ))}
        </nav>
      </header>
      <div ref={contentRef} className="settings-scroll">
        <div className="settings-sheet">
          <div className="settings-chapter-row">
            <h2 className="settings-chapter"><activeTab.icon size={20} aria-hidden="true" />{t(activeTab.labelKey)}</h2>
            {activeTab.id === "model" && (
              <ModelConfigTransfer disabled={savingSettings || providerReadState === "loading"} onImported={handleImported} />
            )}
          </div>
          {!savingSettings && !saveError && hasUnsavedChanges ? <p className="mb-4 text-sm text-muted">{t("studio.settings.unsaved", { defaultValue: "Unsaved changes" })}</p> : null}
          {!savingSettings && !saveError && !hasUnsavedChanges && saveSucceeded ? <p role="status" className="mb-4 text-sm text-success">{t("studio.settings.savedLocally", { defaultValue: "Changes saved." })}</p> : null}
          {savingSettings ? <p role="status" className="mb-4 rounded-lg border border-border-subtle bg-surface px-3 py-2 text-sm text-muted">{t("studio.settings.saving", { defaultValue: "Saving changes…" })}</p> : null}
          {saveError ? <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-error/25 bg-surface px-3 py-2 text-sm text-error">
            <span>{t("studio.settings.saveFailed", { defaultValue: "Could not save changes. Please try again." })}</span>
            <IconButton
              icon={RotateCcw}
              label={t("studio.settings.retry", { defaultValue: "Retry" })}
              onClick={() => {
                if (retrySettingsRef.current) void runSettingsAction(retrySettingsRef.current);
              }}
              className="focus-ring h-9 shrink-0 rounded-lg px-3 font-medium hover:bg-subtle"
            />
          </div> : null}
          <fieldset disabled={savingSettings} aria-busy={savingSettings} className="min-w-0 border-0 p-0">
          {activeTab.id === "general" ? (
            <GeneralSettingsPanel
              t={t}
              language={language}
              trashSettings={trashSettings}
              trashSaved={trashSaved}
              fontSize={fontSize}
              fontSizeSaved={fontSizeSaved}
              theme={theme}
              appVersion={appVersion}
              updateSupported={updateSupported === true}
              fontSizeLabelKeys={FONT_SIZE_LABEL_KEYS}
              onLanguageChange={handleLanguageChange}
              onTrashSettingsChange={(settings) => { clearSaveFeedback(); setTrashSaved(false); setTrashSettings(settings); }}
              onSaveTrashRetention={() => void runSettingsAction(() => handleSaveTrashRetention())}
              onOpenTrash={() => navigate(ROUTES.trash)}
              onFontSizeChange={(nextSize) =>
                void runSettingsAction(() => handleFontSizeChange(nextSize))
              }
              onThemeChange={setTheme}
              onCheckUpdate={() => void handleCheckUpdate()}
              updateChecking={updateChecking}
            />
          ) : activeTab.id === "model" ? (
            <ModelSettingsPanel
              key={importRevision}
              t={t}
              imageModel={imageModel}
              modelSaved={modelSaved}
              providerState={providerState}
              providerReadState={providerReadState}
              onRetryProviderLoad={() => setProviderRevision(value => value + 1)}
              selectedProviderId={selectedProviderId}
              providerSaved={providerSaved}
              providerDirty={JSON.stringify(providerState) !== JSON.stringify(savedProviderState)}
              onSelectImageModel={handleSelectImageModel}
              onSaveModel={() => void runSettingsAction(() => handleSaveModel())}
              onSelectProvider={(providerId) => {
                setSelectedProviderId(providerId);
                setProviderSaved(false);
              }}
              onProviderNameChange={(name) =>
                updateSelectedProvider((provider) => ({ ...provider, name }))
              }
              onProviderApiKeyClear={() => updateSelectedProvider((profile) => ({ ...profile, api_key: "", credential_update: { action: "clear" } }))}
              onProviderApiKeyChange={(apiKey) =>
                updateSelectedProvider((provider) => ({
                  ...provider,
                  api_key: apiKey,
                  credential_update: undefined,
                }))
              }
              onProviderEndpointModeChange={(mode) =>
                updateSelectedProvider((provider) => ({
                  ...provider,
                  endpoint_settings: {
                    ...provider.endpoint_settings,
                    mode,
                  },
                }))
              }
              onProviderBaseUrlChange={(url) =>
                updateSelectedProvider((provider) => ({
                  ...provider,
                  endpoint_settings: {
                    ...provider.endpoint_settings,
                    base_url: url,
                  },
                }))
              }
              onProviderGenerationUrlChange={(url) =>
                updateSelectedProvider((provider) => ({
                  ...provider,
                  endpoint_settings: {
                    ...provider.endpoint_settings,
                    generation_url: url,
                  },
                }))
              }
              onProviderEditUrlChange={(url) =>
                updateSelectedProvider((provider) => ({
                  ...provider,
                  endpoint_settings: {
                    ...provider.endpoint_settings,
                    edit_url: url,
                  },
                }))
              }
              onCreateProvider={() => void runSettingsAction(() => handleCreateProvider())}
              onDeleteProvider={(providerId) =>
                void runSettingsAction(() => handleDeleteProvider(providerId))
              }
              onSetActiveProvider={(providerId) =>
                void runSettingsAction(() => handleSetActiveProvider(providerId))
              }
              onSaveProvider={() => void runSettingsAction(() => handleSaveProvider())}
              onCancelProviderEdit={() => void handleCancelProviderEdit()}
            />
          ) : (
            <LogsPanel
              t={t}
              logs={logs}
              readState={logsState}
              onRetryLogs={() => setLogsRevision(revision => revision + 1)}
              totalLogs={totalLogs}
              logPage={logPage}
              totalPages={totalPages}
              logType={logType}
              logLevel={logLevel}
              logSettings={logSettings}
              selectedLog={selectedLog}
              responseContent={responseContent}
              streamConnected={streamConnected}
              runtimeLogs={runtimeLogs}
              runtimeLogsRef={runtimeLogsRef}
              autoScrollRuntimeLogs={autoScrollRuntimeLogs}
              copiedLogTarget={copiedLogTarget}
              onAutoScrollRuntimeLogsChange={setAutoScrollRuntimeLogs}
              onCopyText={(text, target) => void handleCopyText(text, target)}
              onClearRuntimeLogs={() => setRuntimeLogs([])}
              onLogTypeChange={(nextType) => {
                setLogType(nextType);
                setLogPage(1);
              }}
              onLogLevelChange={(nextLevel) => {
                setLogLevel(nextLevel);
                setLogPage(1);
              }}
              onSaveRetention={(days) => void runSettingsAction(() => handleSaveRetention(days))}
              onOpenClearLogs={() => setClearLogsOpen(true)}
              onSelectLog={(log) => void handleSelectLog(log)}
              onLogPageChange={setLogPage}
              onCloseSelectedLog={() => setSelectedLog(null)}
            />
          )}
        </fieldset>
        </div>
      </div>
      <ConfirmDialog
        open={clearLogsOpen}
        title={t("log.clearConfirm")}
        description={t("log.clearScope")}
        confirmLabel={t("log.clearLogs")}
        cancelLabel={t("favorites.cancel")}
        onConfirm={() => void handleConfirmClearLogs()}
        onCancel={() => setClearLogsOpen(false)}
        loading={clearingLogs}
      />
    </div>
  );
}
