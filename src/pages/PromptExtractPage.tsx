import { ChevronDown, Check, CircleCheck, Copy, Heart, History, ImagePlus, Loader2, RotateCcw, ScanLine, NotebookPen, ArrowUpRight, Settings } from "lucide-react";
import HistoryImage from "../components/common/HistoryImage";
import { IconButton } from "../components/common/IconButton";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { createConversation, pickSourceImages, toAssetUrl } from "../lib/api";
import { normalizePromptFavorite } from "../lib/generatePageHelpers";
import { normalizeLanguage } from "../lib/languages";
import { formatLocalDateTime } from "../lib/utils";
import {
  useCreatePromptFavoriteMutation,
  useDeletePromptFavoriteMutation,
  usePromptFavoritesQuery,
} from "../lib/queries/favorites";
import {
  useExtractPromptFromImageMutation,
  usePromptExtractionsQuery,
} from "../features/promptExtraction/queries";
import { useLlmConfigsQuery } from "../features/llm/queries";
import { ROUTES } from "../app/routes/contracts";
import "./PromptExtractPage.css";

export default function PromptExtractPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { data: llmConfigs = [] } = useLlmConfigsQuery();
  const { data: promptFavorites = [] } = usePromptFavoritesQuery();
  const history = usePromptExtractionsQuery(20);
  const promptExtractions = history.data ?? [];
  const extractMutation = useExtractPromptFromImageMutation();
  const createFavoriteMutation = useCreatePromptFavoriteMutation();
  const deleteFavoriteMutation = useDeletePromptFavoriteMutation();
  // A completed extraction may enter history after the user has moved to a different draft.
  const draftRevision = useRef(0);
  const [imagePath, setImagePath] = useState("");
  const [prompt, setPrompt] = useState("");
  const [hasResult, setHasResult] = useState(false);
  const [copied, setCopied] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [selectedConfigId, setSelectedConfigId] = useState("");
  const [copyError, setCopyError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);

  const multimodalConfigs = useMemo(
    () =>
      llmConfigs.filter(
        (config) => config.enabled && config.capability === "multimodal",
      ),
    [llmConfigs],
  );
  useEffect(() => {
    if (!multimodalConfigs.some((config) => config.id === selectedConfigId)) {
      setSelectedConfigId(multimodalConfigs[0]?.id ?? "");
    }
  }, [multimodalConfigs, selectedConfigId]);
  const language = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
  const normalizedPrompt = normalizePromptFavorite(prompt);
  const favoritedPrompt = promptFavorites.find(
    (favorite) => normalizePromptFavorite(favorite.prompt) === normalizedPrompt,
  );

  useEffect(() => {
    if (!copied) return;

    const timer = window.setTimeout(() => setCopied(false), 1200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handlePickImage = useCallback(async () => {
    setActionError(null);
    try {
      const paths = await pickSourceImages();
      if (paths.length > 0) {
        draftRevision.current += 1;
        setImagePath(paths[0]);
        setHasResult(false);
        setPrompt("");
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const handleExtract = useCallback(async () => {
    if (!imagePath || !selectedConfigId) return;
    const revision = ++draftRevision.current;

    setActionError(null);
    setCopied(false);
    setCopyError(null);
    try {
      const result = await extractMutation.mutateAsync({
        imagePath,
        configId: selectedConfigId,
        language,
      });
      if (revision === draftRevision.current) { setPrompt(result.prompt); setHasResult(true); }
    } catch (error) {
      if (revision === draftRevision.current) {
        setActionError(error instanceof Error ? error.message : String(error));
      }
    }
  }, [extractMutation, imagePath, language, selectedConfigId]);

  const handleCopy = useCallback(async () => {
    if (!prompt) return;

    setCopied(false);
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      setCopyError(
        t("studio.copyFailed", { defaultValue: "Could not copy. Try again." }),
      );
    }
  }, [prompt, t]);

  const handleFavorite = useCallback(async () => {
    if (!prompt) return;

    setFavoriteError(null);
    try {
      if (favoritedPrompt) {
        await deleteFavoriteMutation.mutateAsync(favoritedPrompt.id);
        return;
      }

      await createFavoriteMutation.mutateAsync(prompt);
    } catch (error) {
      setFavoriteError(error instanceof Error ? error.message : String(error));
    }
  }, [createFavoriteMutation, deleteFavoriteMutation, favoritedPrompt, prompt]);

  const handleUsePrompt = useCallback(async () => {
    if (!prompt) return;

    setActionError(null);
    try {
      const conversation = await createConversation();
      navigate(ROUTES.generate, {
        state: {
          pendingPrompt: prompt,
          activateConversationId: conversation.id,
        },
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }, [navigate, prompt]);

  const canExtract =
    !!imagePath && !!selectedConfigId && !extractMutation.isPending;

  const handleSelectHistory = useCallback(
    (historyItem: { image_path: string; prompt: string }) => {
      draftRevision.current += 1;
      setImagePath(historyItem.image_path);
      setPrompt(historyItem.prompt);
      setHasResult(true);
      setCopied(false);
      setFavoriteError(null);
      setCopyError(null);
      setActionError(null);
    },
    [],
  );

  return (
    <div className="extract-workspace h-full overflow-auto bg-background">
      <div className="extract-sheet">
        <header className="extract-heading">
          <h1 className="text-base font-semibold tracking-tight text-foreground">
            {t("extract.title")}
          </h1>
        </header>

        <div className="extract-layout" data-empty={!imagePath && !hasResult || undefined}>
        <div className="extract-desk">
          <section className="extract-source flex min-w-0 flex-col gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <ScanLine size={17} aria-hidden />{t("extract.uploadTitle")}
              </h2>
            </div>

            <button
              type="button"
              onClick={handlePickImage}
              title={t(imagePath ? "extract.changeImage" : "extract.selectImage")}
              aria-label={t(imagePath ? "extract.changeImage" : "extract.selectImage")}
              disabled={extractMutation.isPending}
              className="extract-source-well focus-ring flex cursor-pointer flex-col items-center justify-center gap-3 px-4 py-5 text-center disabled:cursor-default"
            >
              {imagePath ? (
                <>
                  <img src={toAssetUrl(imagePath)} alt="" className="h-full min-h-0 w-full object-contain" />
                  <span className="extract-replace" aria-hidden="true"><ImagePlus size={17} /></span>
                </>
              ) : (
                <span className="extract-upload-action">
                  <ImagePlus size={23} aria-hidden="true" />
                  {t("extract.selectImage")}
                </span>
              )}
            </button>


            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
              {t("studio.visionModel", { defaultValue: "Vision model" })}
              <select
                value={selectedConfigId}
                onChange={(event) => setSelectedConfigId(event.target.value)}
                disabled={
                  multimodalConfigs.length === 0 || extractMutation.isPending
                }
                className="studio-input focus-ring select-control h-9 w-full rounded-lg px-3 pr-8 text-sm text-foreground"
              >
                {multimodalConfigs.length === 0 && (
                  <option value="">
                    {t("studio.noVisionModel", {
                      defaultValue: "No vision model available",
                    })}
                  </option>
                )}
                {multimodalConfigs.map((config) => (
                  <option key={config.id} value={config.id}>
                    {config.name || config.model}
                  </option>
                ))}
              </select>
            </label>

            <div className="extract-source-submit">
              <div className="min-w-0">
                {imagePath && <p title={imagePath} className="truncate text-xs text-muted">
                  {imagePath.split(/[\\/]/).pop()}
                </p>}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-busy={extractMutation.isPending}
                  onClick={handleExtract}
                  disabled={!canExtract}
                  className="extract-action studio-control-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {extractMutation.isPending ? <Loader2 size={16} aria-hidden className="animate-spin" /> : <ScanLine size={16} aria-hidden />}
                  {t(extractMutation.isPending ? "extract.extracting" : "extract.extractPrompt")}
                </button>
              </div>
            </div>

            {actionError && (
              <p
                role="alert"
                className="rounded-lg border border-error/20 bg-error/5 px-3 py-2 text-xs text-error"
              >
                {actionError}
              </p>
            )}
            {!selectedConfigId && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-warning pl-3 text-xs leading-5 text-foreground">
                {t("extract.noMultimodalConfig")}
                <IconButton
                  icon={Settings}
                  label={t("nav.settings")}
                  onClick={() => navigate(ROUTES.settings + "?tab=model")}
                  className="focus-ring min-h-8 rounded px-1 text-xs font-medium text-primary hover:underline"
                />
              </div>
            )}
          </section>

          <section className="extract-result flex min-h-0 min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <NotebookPen size={17} aria-hidden />{t("extract.resultTitle")}
                </h2>
              </div>
            </div>

            {hasResult ? <textarea
              value={prompt}
              aria-label={t("extract.resultTitle")}
              onChange={(event) => {
                draftRevision.current += 1;
                setPrompt(event.target.value);
                setCopied(false);
                setCopyError(null);
              }}
              placeholder={t("extract.resultPlaceholder")}
              spellCheck={false}
              className="extract-transcript focus-ring min-h-44 flex-1 w-full resize-y p-4 text-sm leading-7 placeholder:text-muted"
            /> : <p className="extract-result-empty text-sm text-muted" role="status">{t("extract.resultPlaceholder")}</p>}

            {copyError && (
              <p role="alert" className="text-xs text-error">
                {copyError}
              </p>
            )}
            {favoriteError && (
              <div
                role="alert"
                className="rounded-lg border border-error/20 bg-error/5 px-3 py-2 text-sm text-error"
              >
                {favoriteError}
              </div>
            )}

            {hasResult && <div className="extract-result-actions flex flex-wrap gap-2">
              <IconButton
                icon={copied ? Check : Copy}
                label={copied ? t("extract.copied") : t("extract.copy")}
                onClick={handleCopy}
                disabled={!prompt}
                className="studio-control focus-ring inline-flex items-center gap-2 rounded-lg min-h-9 px-4 py-2 text-sm font-medium hover:studio-control-hover disabled:cursor-not-allowed disabled:opacity-50"
              />
              <IconButton
                icon={Heart}
                aria-pressed={Boolean(favoritedPrompt)}
                label={favoritedPrompt ? t("extract.unfavorite") : t("extract.favorite")}
                onClick={handleFavorite}
                disabled={!prompt}
                className="aria-pressed:[&>svg]:fill-current studio-control focus-ring inline-flex items-center gap-2 rounded-lg min-h-9 px-4 py-2 text-sm font-medium hover:studio-control-hover disabled:cursor-not-allowed disabled:opacity-50"
              />
              <button
                type="button"
                onClick={handleUsePrompt}
                disabled={!prompt}
                className="extract-action studio-control-primary focus-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                {t("extract.usePrompt")}
                <ArrowUpRight size={16} aria-hidden />
              </button>
            </div>}
          </section>
        </div>

        <section className="extract-history">
          <h2>
            <button
              type="button"
              className="extract-history-toggle focus-ring"
              aria-expanded={historyOpen}
              aria-controls="extract-history-items"
              onClick={() => setHistoryOpen(open => !open)}
            >
              <History size={17} aria-hidden />{t("extract.historyTitle")}
              {promptExtractions.length > 0 && <span className="extract-history-count">{promptExtractions.length}</span>}
              <ChevronDown className="extract-disclosure" aria-hidden size={17} />
            </button>
          </h2>
          <div id="extract-history-items" hidden={!historyOpen}>
          {history.isError && (
            <div className="extract-history-feedback" role="alert">
              <span>{t("extract.historyFailed")}</span>
              <IconButton
                icon={RotateCcw}
                label={t("generate.retry")}
                className="studio-control focus-ring rounded-lg px-3 py-2"
                onClick={() => void history.refetch()}
              />
            </div>
          )}
          {history.isPending ? (
            <p className="extract-history-feedback" role="status">{t("extract.historyLoading")}</p>
          ) : promptExtractions.length === 0 && !history.isError ? (
            <div className="mt-3 border-t border-border-subtle py-3 text-xs text-muted">
              {t("extract.historyEmpty")}
            </div>
          ) : (
            <div className="extract-history-list">
              {promptExtractions.map((historyItem) => {
                const isActive =
                  historyItem.image_path === imagePath &&
                  historyItem.prompt === prompt;

                return (
                  <div key={historyItem.id} className="extract-history-entry relative" data-selected={isActive}>
                    <HistoryImage key={historyItem.image_path} owner="extraction" recordId={historyItem.id} path={historyItem.image_path}
                      className="extract-history-image" onRelink={path => {
                        if (imagePath === historyItem.image_path) setImagePath(path);
                        void history.refetch();
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted">
                        {formatLocalDateTime(historyItem.updated_at || historyItem.created_at)}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm font-medium leading-relaxed text-foreground">
                        {historyItem.prompt}
                      </p>
                      <p title={historyItem.image_path} className="mt-1 truncate text-xs text-muted">
                        {historyItem.image_path.split(/[\\/]/).pop()}
                      </p>
                    </div>
                    <IconButton
                      showLabel icon={isActive ? CircleCheck : ArrowUpRight}
                      label={t("generationDesign.openRecord")}
                      aria-label={t("generationDesign.openRecord") + " · " + historyItem.prompt.slice(0, 40)}
                      aria-pressed={isActive}
                      className="after:absolute after:inset-0"
                      onClick={() => handleSelectHistory(historyItem)}
                    />
                  </div>
                );
              })}
            </div>
          )}
          </div>
        </section>
        </div>
      </div>
    </div>
  );
}
