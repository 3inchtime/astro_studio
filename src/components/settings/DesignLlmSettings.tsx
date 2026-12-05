import { RotateCcw } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  setDesignLlmSelection,
  type DesignLlmRole,
} from "../../features/llm/commands";
import { designLlmSelectionQuery } from "../../features/llm/queries";
import type { LlmConfig } from "../../types";

interface Props {
  configs: LlmConfig[];
  loading: boolean;
}

function ServicePicker({ role, configs, loading }: Props & { role: DesignLlmRole }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const query = designLlmSelectionQuery(role);
  const selection = useQuery(query);
  const save = useMutation({
    mutationFn: (id: string | null) => setDesignLlmSelection(role, id),
    onSuccess: (_, id) => client.setQueryData(query.queryKey, id),
  });
  const select = useRef<HTMLSelectElement>(null);
  const focused = useRef(false);
  const id = "design-llm-" + role;
  useEffect(() => {
    if (!loading && selection.isSuccess && !focused.current && window.location.hash === "#" + id) {
      focused.current = true;
      select.current?.focus();
    }
  }, [id, loading, selection.isSuccess]);

  const choices = configs.filter((c) => role === "layout" || c.capability === "multimodal");
  const value = (save.isPending ? save.variables : selection.data) ?? "";
  const missing = value !== "" && !choices.some((c) => c.id === value);
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {t(role === "layout" ? "promoLayout.layoutLlm" : "promoLayout.modelingLlm")}
      </label>
      <select
        id={id}
        ref={select}
        value={value}
        aria-describedby={id + "-hint"}
        disabled={loading || !selection.isSuccess || save.isPending}
        className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm"
        onChange={(event) => save.mutate(event.target.value || null)}
      >
        <option value="">{t("promoLayout.designLlmAutomatic")}</option>
        {missing && (
          <option value={value} disabled>
            {t("promoLayout.designLlmUnavailable")}
          </option>
        )}
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name} · {c.model}
          </option>
        ))}
      </select>
      <p id={id + "-hint"} className="text-xs leading-relaxed text-muted">
        {t(role === "layout" ? "promoLayout.layoutLlmHint" : "promoLayout.modelingLlmHint")}
      </p>
      {selection.isError && (
        <IconButton
          icon={RotateCcw}
          label={t("promoLayout.designLlmRetry")}
          className="focus-ring min-h-8 justify-self-start text-sm text-primary"
          onClick={() => void selection.refetch()}
        />
      )}
      {save.isError && (
        <p role="alert" className="text-xs text-error">
          {t("settings.llm.saveError")}
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className="text-xs text-muted">
          {t("settings.saved")}
        </p>
      )}
    </div>
  );
}

export function DesignLlmSettings(props: Props) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="design-llm-heading" className="mt-6 border-t border-border-subtle pt-5">
      <h3 id="design-llm-heading" className="text-base font-semibold text-foreground">
        {t("promoLayout.designLlm")}
      </h3>
      <p className="mt-1 text-xs leading-relaxed text-muted">{t("promoLayout.designLlmHint")}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <ServicePicker role="modeling" {...props} />
        <ServicePicker role="layout" {...props} />
      </div>
    </section>
  );
}
