import { useId, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { IconButton } from "../../components/common/IconButton";
import { getModelingEffort, setModelingEffort, type ModelingEffort, setDesignLlmSelection, type DesignLlmRole } from "../llm/commands";
import { designLlmSelectionQuery, useLlmConfigsQuery } from "../llm/queries";

const pickerControl = "studio-input focus-ring h-9 min-w-0 rounded-lg px-2 text-sm";
const pickerLabel = "text-xs font-medium text-muted";

const effortLevels: ModelingEffort[] = ["default", "off", "low", "high", "max"];
function ModelingEffortPicker({ configId, model }: { configId: string; model: string }) {
  const { t } = useTranslation();
  const id = useId();
  const client = useQueryClient();
  const queryKey = ["settings", "modeling-effort", configId, model];
  const query = useQuery({ queryKey, queryFn: () => getModelingEffort(configId, model) });
  const save = useMutation({
    mutationFn: (level: ModelingEffort) => setModelingEffort(configId, model, level),
    onSuccess: level => client.setQueryData(queryKey, level),
  });
  return <div className="grid min-w-0 gap-1.5">
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={id} className={pickerLabel}>{t("promoLayout.effortLabel")}</label>
      {query.isError && <IconButton icon={RotateCcw} label={t("promoLayout.designLlmRetry")} onClick={() => void query.refetch()} />}
    </div>
    <select id={id} className={pickerControl} value={(save.isPending ? save.variables : query.data) ?? "default"}
      disabled={!query.isSuccess || save.isPending} onChange={e => save.mutate(e.target.value as ModelingEffort)}>
      {effortLevels.map(level => <option key={level} value={level}>{t("promoLayout.effort_" + level)}</option>)}
    </select>
    {save.isError && <span role="alert">{t("settings.llm.saveError")}</span>}
  </div>;
}

export function DesignServicePicker({ role, needsVision = role === "modeling", children }: { role: DesignLlmRole; needsVision?: boolean; children?: ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  const client = useQueryClient();
  const configs = useLlmConfigsQuery();
  const query = designLlmSelectionQuery(role);
  const selection = useQuery(query);
  const save = useMutation({
    mutationFn: (configId: string | null) => setDesignLlmSelection(role, configId),
    onSuccess: (_, configId) => client.setQueryData(query.queryKey, configId),
  });

  const choices = (configs.data ?? []).filter(c => !needsVision || c.capability === "multimodal");
  const value = (save.isPending ? save.variables : selection.data) ?? "";
  const incompatible = needsVision && configs.data?.some(c => c.id === value && c.capability !== "multimodal");
  const selected = choices.find(c => c.id === value);
  const auto = (configs.data ?? []).filter(c => c.enabled);
  const effective = value ? selected : needsVision ? auto.find(c => c.capability === "multimodal")
    : auto.find(c => c.capability === "text") ?? auto.find(c => c.capability === "multimodal");
  const supportsEffort = effective && ["deepseek-flash", "deepseek-v4-flash", "deepseek-v4-pro"].includes(effective.model);
  const failed = selection.isError || configs.isError;
  return (
    <div className={role === "modeling" ? "model-service-fields grid min-w-0 gap-1.5" : "grid min-w-0 gap-1.5"}>
      <label htmlFor={id} className={pickerLabel}>
        {t(role === "layout" ? "promoLayout.layoutLlm" : "promoLayout.modelingLlm")}
      </label>
      <div className="service-control-row flex min-w-0 items-center gap-1">
        <select id={id} value={value}
          disabled={!configs.isSuccess || !selection.isSuccess || save.isPending}
          className={pickerControl + " flex-1"}
          onChange={e => save.mutate(e.target.value || null)}>
          <option value="">{t("promoLayout.designLlmAutomatic")}</option>
          {value && !choices.some(c => c.id === value) && (
            <option value={value} disabled>{t(incompatible ? "promoLayout.designLlmVision" : "promoLayout.designLlmUnavailable")}</option>
          )}
          {choices.map(c => <option key={c.id} value={c.id}>{c.name} · {c.model}</option>)}
        </select>
        <div className="service-actions flex items-center gap-1 empty:hidden">
        {children}
        {failed && <IconButton icon={RotateCcw} label={t("promoLayout.designLlmRetry")}
          onClick={() => { void configs.refetch(); void selection.refetch(); }} />}
        </div>
      </div>
      {role === "modeling" && selection.isSuccess && !save.isPending && supportsEffort &&
        <ModelingEffortPicker key={JSON.stringify([effective.id, effective.model])} configId={effective.id} model={effective.model} />}
      {(failed || save.isError) && <p role="alert" className="text-xs text-error">
        {t(failed ? "settings.llm.loadError" : "settings.llm.saveError")}
      </p>}
    </div>
  );
}
