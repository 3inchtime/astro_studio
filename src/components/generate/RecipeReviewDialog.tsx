import { Check, FilePlus2, SlidersHorizontal, X } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { listRecipeProviders } from "../../lib/recipeApi";

const providerWarnings = ["legacy_incomplete", "provider_missing", "endpoint_changed", "provider_unconfigured"];
const sourceWarnings = ["source_missing", "sources_require_selection", "invalid_job"];

export function needsRecipeProvider(warnings: string[]) {
  return warnings.some(w => providerWarnings.includes(w));
}
export function needsSourceRemoval(warnings: string[]) {
  return warnings.some(w => sourceWarnings.includes(w));
}

export default function RecipeReviewDialog({ warnings, model, replaceDraft, onApply, onClose, onStartNew }: {
  warnings: string[];
  model: string;
  replaceDraft: boolean;
  onApply: (provider?: string) => void;
  onClose: () => void;
  onStartNew?: () => void;
}) {
  const { t } = useTranslation();
  const ref = useDialogFocus({ open: true, onClose });
  const id = useId();
  const needsProvider = needsRecipeProvider(warnings);
  const [providers, setProviders] = useState<{ id: string; name: string }[]>();
  const [chosen, setChosen] = useState("");
  useEffect(() => {
    if (!needsProvider) return;
    let current = true;
    listRecipeProviders(model).then(items => {
      if (current) { setProviders(items); setChosen(items[0]?.id ?? ""); }
    }).catch(() => { if (current) setProviders([]); });
    return () => { current = false; };
  }, [model, needsProvider]);
  const understood = warnings.every(w => [...providerWarnings, ...sourceWarnings, "unknown_model", "invalid_parameters", "provider_outcome_unknown"].includes(w));
  const details = [
    ...(replaceDraft ? ["recipe.replaceDraftDescription"] : []),
    ...(needsSourceRemoval(warnings) ? ["recipe.removeSources"] : []),
    ...(warnings.includes("unknown_model") ? ["recipe.useCurrentModel"] : warnings.includes("invalid_parameters") ? ["recipe.resetParameters"] : []),
    ...(warnings.includes("provider_outcome_unknown") ? ["recipe.warnings.provider_outcome_unknown"] : []),
    ...(!understood ? ["recipe.loadFailed"] : []),
  ];
  return (
    <div className="studio-modal-backdrop fixed inset-0 z-50 grid place-items-center p-4">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}
        className="studio-floating-panel studio-dialog grid max-h-full w-full max-w-md gap-4 overflow-auto rounded-xl p-5 outline-none">
        <header className="flex items-center gap-2 border-b border-border pb-3">
          <SlidersHorizontal size={18} className="shrink-0 text-primary" aria-hidden />
          <h2 id={id} className="min-w-0 text-base font-semibold">{t("recipe.retrySettings")}</h2>
        </header>
        {needsProvider && <div className="grid gap-2" aria-busy={providers === undefined}>
          <label className="grid gap-1.5 text-sm font-medium">{t("recipe.providerLabel")}
            <select className="studio-control focus-ring min-h-9 rounded-lg px-3 text-sm" value={chosen} disabled={!providers?.length} onChange={e => setChosen(e.target.value)}>
              {!chosen && <option value="">{t("recipe.providerLabel")}</option>}
              {providers?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {providers?.length === 0 && <p role="status" className="text-xs text-muted">{t("recipe.noProviders")}</p>}
          {warnings.filter(w => providerWarnings.includes(w) && w !== "legacy_incomplete").map(w =>
            <p key={w} className="text-xs text-muted">{t("recipe.warnings." + w)}</p>)}
        </div>}
        {details.length > 0 && (
          <ul className="grid gap-2 border-l-2 border-warning pl-3 text-sm leading-relaxed text-muted">
            {details.map(key => <li key={key}>{t(key)}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-3">
          {onStartNew && (
            <IconButton
              icon={FilePlus2}
              label={t("recipe.startFresh")}
              className="focus-ring mr-auto rounded-md px-2 py-2 text-xs text-muted hover:bg-subtle"
              onClick={onStartNew}
            />
          )}
          <IconButton
            icon={X}
            label={t("favorites.cancel")}
            data-autofocus
            className="studio-control focus-ring rounded-lg px-3 py-2 text-sm"
            onClick={onClose}
          />
          <IconButton
            icon={Check}
            label={t("recipe.applyToDraft")}
            className="studio-control-primary focus-ring rounded-lg px-3 py-2 text-sm disabled:opacity-50"
            disabled={!understood || (needsProvider && !chosen)}
            onClick={() => onApply(needsProvider ? chosen : undefined)}
          />
        </div>
      </div>
    </div>
  );
}
