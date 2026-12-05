import { ListRestart, Loader2 } from "lucide-react";
import { IconButton } from "../common/IconButton";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { listAvailableLlmModels, type AvailableLlmModel } from "../../features/llm/commands";
import { llmProtocols } from "../../lib/llmConfigDefaults";
import { generationErrorMessage } from "../../lib/generationMessages";
import type { LlmConfig } from "../../types";

function discoveryError(error: unknown) {
  const message = generationErrorMessage(error);
  if (message && ["modelListUrl", "modelListCredential", "modelListInvalid"].includes(message))
    return message;
  const status = (error as { detail?: { status?: number } } | null)?.detail?.status;
  return status === 401 || status === 403 ? "modelListAuth" : "modelListFailed";
}

export function LlmModelField({
  config,
  onChange,
}: {
  config: LlmConfig;
  onChange: (c: LlmConfig) => void;
}) {
  const { t } = useTranslation();
  const [models, setModels] = useState<AvailableLlmModel[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    setModels([]);
    setStatus("");
    setLoading(false);
    return () => {
      generation.current++;
    };
  }, [
    config.id,
    config.protocol,
    config.base_url,
    config.api_key,
    config.api_key_configured,
    config.credential_update?.action,
  ]);

  async function discover() {
    const ticket = ++generation.current;
    setLoading(true);
    setStatus("");
    setModels([]);
    try {
      const list = await listAvailableLlmModels(config);
      if (generation.current !== ticket) return;
      setModels(list);
      if (!list.length) setStatus("modelListEmpty");
    } catch (error) {
      if (generation.current === ticket) setStatus(discoveryError(error));
    } finally {
      if (generation.current === ticket) setLoading(false);
    }
  }
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label className="grid gap-1.5">
        <span className="text-xs font-medium text-muted">{t("settings.llm.formModel")}</span>
        <input
          type="text"
          value={config.model}
          onChange={(e) => onChange({ ...config, model: e.target.value })}
          placeholder={llmProtocols[config.protocol].modelPlaceholder}
          className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm placeholder:text-muted"
        />
      </label>
      <IconButton
        icon={loading ? Loader2 : ListRestart}
        label={t(loading ? "settings.llm.modelListLoading" : "settings.llm.modelListFetch")}
        disabled={loading || !config.base_url.trim()}
        onClick={() => void discover()}
        className="focus-ring min-h-8 justify-self-start rounded text-xs font-medium text-primary disabled:opacity-50"
      />
      {models.length > 0 && (
        <select
          aria-label={t("settings.llm.modelListChoose")}
          value=""
          className="studio-input focus-ring h-9 w-full rounded-lg px-3 text-sm"
          onChange={(e) => {
            const choice = models.find((m) => m.id === e.target.value);
            if (choice)
              onChange({
                ...config,
                model: choice.id,
                capability:
                  choice.imageInput == null
                    ? config.capability
                    : choice.imageInput
                      ? "multimodal"
                      : "text",
              });
          }}
        >
          <option value="" disabled>
            {t("settings.llm.modelListChoose")}
          </option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
              {m.imageInput != null &&
                " · " +
                  t(m.imageInput ? "settings.llm.capabilityMultimodal" : "settings.llm.capabilityText")}
            </option>
          ))}
        </select>
      )}
      {status && (
        <p role="status" className="text-xs text-muted">
          {t("settings.llm." + status)}
        </p>
      )}
    </div>
  );
}
