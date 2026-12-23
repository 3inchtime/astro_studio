import { Check, ChevronLeft, ChevronRight, Copy, FileSearch, FileText, RotateCcw, Trash2, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useRef, type RefObject } from "react";
import { AnimatePresence, motion } from "framer-motion";

import type { TFunction } from "i18next";
import type { LogEntry, LogSettings, RuntimeLogEntry } from "../../types";
import {
  formatPersistedLog,
  formatRuntimeLogs,
  formatStructuredText,
} from "../../lib/settingsLogs";

const LOG_TYPES = ["", "api_request", "api_response", "generation", "system"] as const;
const LOG_LEVELS = ["", "debug", "info", "warn", "error"] as const;

const levelColors: Record<string, string> = {
  debug: "bg-surface text-muted",
  info: "bg-surface text-primary",
  warn: "bg-surface text-warning",
  error: "bg-surface text-error",
};

const typeLabels: Record<string, string> = {
  api_request: "log.apiRequest",
  api_response: "log.apiResponse",
  generation: "log.generation",
  system: "log.system",
};

const levelLabels: Record<string, string> = {
  debug: "log.debug",
  info: "log.info",
  warn: "log.warn",
  error: "log.error",
};

interface LogsPanelProps {
  t: TFunction;
  logs: LogEntry[];
  streamConnected?: boolean;
  readState?: "loading" | "ready" | "error";
  onRetryLogs?: () => void;
  totalLogs: number;
  logPage: number;
  totalPages: number;
  logType: string;
  logLevel: string;
  logSettings: LogSettings;
  selectedLog: LogEntry | null;
  responseContent: string | null;
  runtimeLogs: RuntimeLogEntry[];
  runtimeLogsRef: RefObject<HTMLDivElement | null>;
  autoScrollRuntimeLogs: boolean;
  copiedLogTarget: "runtime" | "detail" | null;
  onAutoScrollRuntimeLogsChange: (enabled: boolean) => void;
  onCopyText: (text: string, target: "runtime" | "detail") => void;
  onClearRuntimeLogs: () => void;
  onLogTypeChange: (logType: string) => void;
  onLogLevelChange: (logLevel: string) => void;
  onSaveRetention: (days: number) => void;
  onOpenClearLogs: () => void;
  onSelectLog: (log: LogEntry) => void;
  onLogPageChange: (updater: (page: number) => number) => void;
  onCloseSelectedLog: () => void;
}

export function LogsPanel({
  t,
  logs,
  streamConnected = false,
  readState = "ready",
  onRetryLogs,
  totalLogs,
  logPage,
  totalPages,
  logType,
  logLevel,
  logSettings,
  selectedLog,
  responseContent,
  runtimeLogs,
  runtimeLogsRef,
  autoScrollRuntimeLogs,
  copiedLogTarget,
  onAutoScrollRuntimeLogsChange,
  onCopyText,
  onClearRuntimeLogs,
  onLogTypeChange,
  onLogLevelChange,
  onSaveRetention,
  onOpenClearLogs,
  onSelectLog,
  onLogPageChange,
  onCloseSelectedLog,
}: LogsPanelProps) {
  const detailPanel = useRef<HTMLElement>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const detailId = selectedLog?.id;
  useEffect(() => {
    if (detailId) detailPanel.current?.focus();
  }, [detailId]);
  return (
    <motion.div
      className="settings-logs"
      key="logs"
      initial={false}
    >
      <div className="space-y-4">
        <div className="studio-card rounded-[12px]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle px-4 py-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-foreground">{t("log.liveTitle")}</h3>
                {streamConnected && <span className="text-xs text-success">
                  {t("log.liveConnected")}
                </span>}
              </div>
              <p className="mt-1 text-xs text-muted">{t("log.liveDesc")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 rounded-[8px] border border-border-subtle bg-subtle/20 px-3 py-1.5 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={autoScrollRuntimeLogs}
                  onChange={(e) => onAutoScrollRuntimeLogsChange(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-border-subtle"
                />
                {t("log.autoScroll")}
              </label>
              <IconButton
                icon={copiedLogTarget === "runtime" ? Check : Copy}
                label={copiedLogTarget === "runtime" ? t("log.copied") : t("log.copyRuntimeLogs")}
                onClick={() => onCopyText(formatRuntimeLogs(runtimeLogs), "runtime")}
                disabled={runtimeLogs.length === 0}
                className="studio-control focus-ring flex h-[30px] items-center gap-1.5 rounded-[8px] px-3 text-xs hover:studio-control-hover disabled:cursor-not-allowed disabled:opacity-40"
              />
              <IconButton showLabel
                icon={X}
                label={t("log.clearView")}
                onClick={onClearRuntimeLogs}
                className="studio-control focus-ring flex h-[30px] items-center gap-1.5 rounded-[8px] px-3 text-xs hover:studio-control-hover"
              />
            </div>
          </div>

          <div
            ref={runtimeLogsRef}
            className="settings-log-stream"
          >
            {runtimeLogs.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-muted">
                <p className="text-xs font-medium">{t("log.liveEmpty")}</p>
                <p className="mt-1 max-w-md text-xs">{t("log.liveHint")}</p>
              </div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {runtimeLogs.map((log) => (
                  <div key={log.sequence} className="grid gap-1 py-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-mono tabular-nums text-muted">{log.timestamp}</span>
                      <span className={`rounded-[4px] px-1.5 py-0.5 text-xs font-semibold ${levelColors[log.level] || "bg-surface text-foreground"}`}>
                        {log.level}
                      </span>
                      <span className="wrap-anywhere text-muted">{log.target}</span>
                    </div>
                    {log.target === "tauri::protocol::asset" && log.message.startsWith("File does not exist at path:") ? (
                      <details className="min-w-0">
                        <summary className="cursor-pointer wrap-anywhere">{t("log.missingAsset", { name: log.message.split(/[\\/]/).pop() })}</summary>
                        <p className="mt-1 whitespace-pre-wrap break-all text-muted">{log.message}</p>
                      </details>
                    ) : <p className="mt-1 whitespace-pre-wrap wrap-anywhere text-foreground">{log.message}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-border-subtle px-4 py-2.5">
            <span className="text-xs text-muted">
              {t("log.liveRecent", { count: runtimeLogs.length })}
            </span>
          </div>
        </div>

        <div className="settings-log-filters">
          <select
            aria-label={t("log.filterType")}
            value={logType}
            onChange={(e) => onLogTypeChange(e.target.value)}
            className="select-control studio-input focus-ring h-9 rounded-[8px] px-3 pr-8 text-sm"
          >
            <option value="">{t("log.allTypes")}</option>
            {LOG_TYPES.filter(Boolean).map((lt) => (
              <option key={lt} value={lt}>{t(typeLabels[lt] || lt)}</option>
            ))}
          </select>

          <select
            aria-label={t("log.filterLevel")}
            value={logLevel}
            onChange={(e) => onLogLevelChange(e.target.value)}
            className="select-control studio-input focus-ring h-9 rounded-[8px] px-3 pr-8 text-sm"
          >
            <option value="">{t("log.allLevels")}</option>
            {LOG_LEVELS.filter(Boolean).map((ll) => (
              <option key={ll} value={ll}>{t(levelLabels[ll] || ll)}</option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">{t("log.retentionDays")}:</span>
            <select
              aria-label={t("log.retentionDays")}
              value={logSettings.retention_days}
              onChange={(e) => onSaveRetention(Number(e.target.value))}
              className="select-control studio-input focus-ring h-[30px] rounded-[6px] px-2 pr-7 text-sm"
            >
              {[3, 7, 14, 30].map((d) => (
                <option key={d} value={d}>{d} {t("log.days")}</option>
              ))}
            </select>
          </div>

          <IconButton showLabel
            icon={Trash2}
            label={t("log.clearLogs")}
            onClick={onOpenClearLogs}
            className="studio-control focus-ring ml-auto flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-sm"
          />
        </div>

        <div className="studio-card rounded-[12px]">
          {readState === "loading" ? (
            <p role="status" className="p-6 text-sm text-muted">{t("log.loading")}</p>
          ) : readState === "error" ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-6">
              <p>{t("log.loadFailed")}</p>
              <IconButton
                icon={RotateCcw}
                label={t("studio.settings.retry")}
                className="studio-control focus-ring studio-button"
                onClick={onRetryLogs}
              />
            </div>
          ) : logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted">
              <FileText size={32} className="mb-3" />
              <p className="text-sm font-medium">{t("log.noLogs")}</p>
              <p className="mt-1 text-xs">{t("log.noLogsHint")}</p>
            </div>
          ) : (
            <>
              <div className="grid settings-log-columns gap-2 border-b border-border-subtle px-4 py-2 text-xs font-medium text-muted">
                <span>{t("log.time")}</span>
                <span>{t("log.filterType")}</span>
                <span>{t("log.filterLevel")}</span>
                <span>{t("log.message")}</span>
              </div>
              <div className="max-h-[500px] overflow-y-auto">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className={`relative grid w-full settings-log-columns gap-2 border-b border-border-subtle/50 px-4 py-2.5 text-left text-xs transition-colors hover:bg-subtle/30 ${
                      selectedLog?.id === log.id ? "bg-surface" : ""
                    }`}
                  >
                    <span className="text-muted font-mono text-xs">{log.timestamp}</span>
                    <span className="text-muted">{log.log_type.replace("_", " ")}</span>
                    <span>
                      <span className={`inline-block rounded-[4px] px-1.5 py-0.5 text-xs font-medium ${levelColors[log.level] || ""}`}>
                        {t(levelLabels[log.level] ?? log.level)}
                      </span>
                    </span>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex-1 truncate text-foreground">{log.message}</span>
                      <IconButton
                        icon={FileSearch}
                        label={log.message || t("log.detail")}
                        onClick={(event) => {
                          detailTrigger.current = event.currentTarget;
                          onSelectLog(log);
                        }}
                        className="settings-row-action"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-border-subtle px-4 py-2.5">
                <span className="text-xs text-muted">
                  {t("log.totalCount", { count: totalLogs })}
                </span>
                <div className="flex items-center gap-1">
                  <IconButton
                    icon={ChevronLeft}
                    label={t("log.prev")}
                    disabled={logPage <= 1}
                    onClick={() => onLogPageChange((p) => p - 1)}
                    className="focus-ring flex h-7 w-7 items-center justify-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-foreground disabled:opacity-30"
                  />
                  <span className="px-2 text-xs text-muted">{logPage} / {totalPages || 1}</span>
                  <IconButton
                    icon={ChevronRight}
                    label={t("log.next")}
                    disabled={logPage >= totalPages}
                    onClick={() => onLogPageChange((p) => p + 1)}
                    className="focus-ring flex h-7 w-7 items-center justify-center rounded-[6px] text-muted transition-colors hover:bg-subtle hover:text-foreground disabled:opacity-30"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        <AnimatePresence>
          {selectedLog && (
            <motion.section
              ref={detailPanel}
              tabIndex={-1}
              aria-labelledby="settings-log-detail-title"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="studio-card rounded-[12px]">
                <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2.5">
                  <h4 id="settings-log-detail-title" className="text-sm font-medium text-foreground">{t("log.detail")}</h4>
                  <div className="flex items-center gap-1.5">
                    <IconButton
                      icon={copiedLogTarget === "detail" ? Check : Copy}
                      label={copiedLogTarget === "detail" ? t("log.copied") : t("log.copyLog")}
                      onClick={() => onCopyText(formatPersistedLog(selectedLog, responseContent), "detail")}
                      className="studio-control focus-ring flex h-7 items-center gap-1.5 rounded-[6px] px-2 text-xs hover:studio-control-hover"
                    />
                    <IconButton
                      icon={X}
                      label={t("update.close")}
                      onClick={() => {
                        onCloseSelectedLog();
                        detailTrigger.current?.focus();
                      }}
                      className="focus-ring flex h-8 w-8 items-center justify-center rounded-[6px] text-muted hover:bg-subtle hover:text-muted"
                    />
                  </div>
                </div>
                <div className="space-y-3 p-4">
                  <div className="settings-log-detail-fields grid grid-cols-[80px_minmax(0,1fr)] gap-2 text-xs">
                    <span className="text-muted">{t("log.time")}</span>
                    <span className="font-mono text-foreground">{selectedLog.timestamp}</span>
                    <span className="text-muted">{t("log.type")}</span>
                    <span className="text-foreground">{selectedLog.log_type}</span>
                    <span className="text-muted">{t("log.level")}</span>
                    <span>
                      <span className={`inline-block rounded-[4px] px-1.5 py-0.5 text-xs font-medium ${levelColors[selectedLog.level] || ""}`}>
                        {t(levelLabels[selectedLog.level] ?? selectedLog.level)}
                      </span>
                    </span>
                    <span className="text-muted">{t("log.message")}</span>
                    <pre className="whitespace-pre-wrap break-words text-foreground">
                      {selectedLog.message}
                    </pre>
                    {selectedLog.generation_id && (
                      <>
                        <span className="text-muted">{t("log.generationId")}</span>
                        <span className="font-mono text-xs text-foreground">{selectedLog.generation_id}</span>
                      </>
                    )}
                  </div>

                  {selectedLog.metadata && (
                    <div>
                      <h4 className="mb-1 text-xs font-medium text-muted">{t("log.metadata")}</h4>
                      <pre className="max-h-[200px] overflow-auto whitespace-pre-wrap break-words rounded-[8px] bg-subtle/30 p-3 text-xs text-foreground">
                        {formatStructuredText(selectedLog.metadata)}
                      </pre>
                    </div>
                  )}

                  {responseContent && (
                    <div>
                      <h4 className="mb-1 text-xs font-medium text-muted">{t("log.rawResponse")}</h4>
                      <pre className="max-h-[300px] overflow-auto whitespace-pre-wrap break-words rounded-[8px] bg-subtle/30 p-3 text-xs text-foreground">
                        {formatStructuredText(responseContent)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
