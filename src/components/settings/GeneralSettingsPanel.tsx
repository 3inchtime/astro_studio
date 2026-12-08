import { Check, Download, Loader2, Save, Trash2, Type } from "lucide-react";
import { IconButton } from "../common/IconButton";
import LibraryBackupPanel from "./LibraryBackupPanel";
import RecoveryNotice from "../generate/RecoveryNotice";

import { useEffect, useState } from "react";
import { searchGenerations } from "../../features/collections/commands";
import type { TFunction } from "i18next";
import type { AppFontSize, TrashSettings } from "../../types";
import { APP_FONT_SIZE_OPTIONS } from "../../lib/fontSize";
import {
  LANGUAGE_OPTIONS,
  normalizeLanguage,
  type SupportedLanguage,
} from "../../lib/languages";
import InterfaceControls from "../theme/InterfaceControls";
import { ThemeCardPicker } from "../theme/ThemeCardPicker";
import type { ThemeId } from "../../lib/themes";

interface GeneralSettingsPanelProps {
  t: TFunction;
  language: SupportedLanguage;
  trashSettings: TrashSettings;
  trashSaved: boolean;
  fontSize: AppFontSize;
  fontSizeSaved: boolean;
  theme: ThemeId;
  appVersion: string;
  updateSupported: boolean;
  fontSizeLabelKeys: Record<AppFontSize, string>;
  onLanguageChange: (language: SupportedLanguage) => void;
  onTrashSettingsChange: (settings: TrashSettings) => void;
  onSaveTrashRetention: () => void;
  onOpenTrash: () => void;
  onFontSizeChange: (fontSize: AppFontSize) => void;
  onThemeChange: (theme: ThemeId) => void;
  onCheckUpdate: () => void;
  updateChecking: boolean;
}

export function GeneralSettingsPanel({
  t,
  language,
  trashSettings,
  trashSaved,
  fontSize,
  fontSizeSaved,
  theme,
  appVersion,
  updateSupported,
  fontSizeLabelKeys,
  onLanguageChange,
  onTrashSettingsChange,
  onSaveTrashRetention,
  onOpenTrash,
  onFontSizeChange,
  onThemeChange,
  onCheckUpdate,
  updateChecking,
}: GeneralSettingsPanelProps) {
  const [trashCount, setTrashCount] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void searchGenerations(undefined, 1, true)
      .then(result => { if (active) setTrashCount(result.total); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  return (
    <div className="settings-general">
      <section aria-labelledby="settings-theme-heading" className="settings-theme-sheet">
        <h2 id="settings-theme-heading" className="text-base font-semibold text-foreground">{t("settings.theme")}</h2>
        <ThemeCardPicker selectedThemeId={theme} t={t} onSelect={onThemeChange} />
        <InterfaceControls />
      </section>
      <section aria-label={t("settings.general")} className="settings-fields">
        <div className="grid content-start gap-2">
          <label htmlFor="settings-language" className="text-sm font-medium text-foreground">{t("settings.language")}</label>
          <select
            id="settings-language"
            aria-label={t("settings.language")}
            value={language}
            onChange={(event) => onLanguageChange(normalizeLanguage(event.target.value))}
            className="select-control studio-input focus-ring h-9 w-full rounded-lg px-3 pr-8 text-sm"
          >
            {LANGUAGE_OPTIONS.map((option) => <option key={option.code} value={option.code}>{option.label}</option>)}
          </select>
        </div>
        <div className="grid content-start gap-2">
          <span className="text-sm font-medium text-foreground">{t("settings.fontSize")}</span>
          <div role="group" aria-label={t("settings.fontSize")} className="settings-font-size-options inline-grid w-fit grid-cols-3">
            {APP_FONT_SIZE_OPTIONS.map((option) => (
              <IconButton
                showLabel icon={Type}
                label={t(fontSizeLabelKeys[option])}
                size={option === "small" ? 14 : option === "large" ? 22 : 18}
                key={option}
                aria-pressed={fontSize === option}
                data-font-size={option}
                onClick={() => onFontSizeChange(option)}
                className={`settings-font-size-control focus-ring flex min-h-8 items-center justify-center gap-2 rounded-md px-2 text-sm transition-colors ${fontSize === option ? "bg-surface font-medium text-foreground" : "text-muted hover:bg-surface"}`}
              />
            ))}
          </div>
          {fontSizeSaved && <span className="text-xs text-success ">{t("settings.saved")}</span>}
        </div>
      </section>



      <LibraryBackupPanel />
      <RecoveryNotice />
      <section className="settings-preference settings-retention">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t("settings.trashRetention")}</h2>
          <p className="mt-1 text-xs leading-relaxed text-muted">{t("settings.trashRetentionDesc")}</p>
        </div>
        <div className="grid justify-items-start gap-3">
          <div className="flex flex-wrap items-center gap-2"><label className="studio-input flex h-9 min-w-0 items-center gap-2 rounded-lg px-3">
            <input
              id="trash-retention"
              type="number"
              aria-label={t("settings.trashRetention")}
              min={1}
              max={365}
              value={trashSettings.retention_days}
              onChange={(event) => onTrashSettingsChange({ ...trashSettings, retention_days: Math.min(365, Math.max(1, Number(event.target.value) || 1)) })}
              className="h-8 w-16 min-w-0 bg-transparent text-sm text-foreground outline-none"
            />
            <span className="text-xs text-muted">{t("settings.days")}</span>
          </label>
          <IconButton
            showLabel icon={trashSaved ? Check : Save}
            label={trashSaved ? t("settings.saved") : t("settings.saveTrashRetention")}
            onClick={onSaveTrashRetention}
            className="studio-control-primary focus-ring inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-medium"
          />
          </div>
          <IconButton showLabel
            icon={Trash2}
            label={trashCount === null ? t("settings.openTrash") : t("settings.openTrashCount", { count: trashCount })}
            onClick={onOpenTrash}
            className="studio-control focus-ring h-9 rounded-lg px-3 text-sm"
          />
        </div>
      </section>

      <section className="settings-preference">
        <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-base font-semibold text-foreground">{t("settings.about")}</h2>
            {appVersion && <span className="text-sm tabular-nums text-muted">v{appVersion}</span>}
        </div>
          {updateSupported && (
            <IconButton
              icon={updateChecking ? Loader2 : Download}
              label={t(updateChecking ? "update.checking" : "update.check")}
              onClick={onCheckUpdate}
              disabled={updateChecking}
              className="studio-control focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium disabled:opacity-50"
            />
          )}
      </section>
    </div>
  );
}
