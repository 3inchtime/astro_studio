import { useQueries } from "@tanstack/react-query";
import type { ImageModel, ModelProviderProfile } from "../types";
import { getModelProviderProfiles } from "./api";
import { getImageModelCatalogEntry, IMAGE_MODEL_CATALOG, isImageModelRetired } from "./modelCatalog";

export function isConfiguredImageProfile(
  model: ImageModel, profile: ModelProviderProfile | undefined, editing: boolean,
): boolean {
  const entry = getImageModelCatalogEntry(model);
  if (!profile?.api_key_configured || isImageModelRetired(entry) || (editing && !entry.supportsEdit)) return false;
  const available = editing ? profile.edit_available : profile.generation_available;
  if (available !== undefined && (!available || !entry.customGatewayOnly)) return available;
  const settings = profile.endpoint_settings;
  if (!settings) return false;
  let endpoint = settings.base_url;
  if (settings.mode === "full_url") {
    endpoint = editing ? settings.edit_url : settings.generation_url;
    if (editing && entry.protocol === "gemini-generate-content" && !endpoint.trim()) {
      endpoint = settings.generation_url;
    }
  }
  try {
    const url = new URL(endpoint);
    if (entry.customGatewayOnly && url.hostname.replace(/\.$/, "") === "api.openai.com") return false;
    return (url.protocol === "https:" || url.protocol === "http:") &&
      !!url.hostname && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

const profileQuery = (id: ImageModel) => ({
  queryKey: ["settings", "provider-profiles", id],
  queryFn: () => getModelProviderProfiles(id),
  retry: false,
});
const profileQueries = IMAGE_MODEL_CATALOG.map(({ id }) => profileQuery(id));

export function useModelsWithSavedKeys(models: ImageModel[]) {
  const queries = useQueries({ queries: models.map(profileQuery) });
  return new Set(models.flatMap((id, index) =>
    queries[index].data?.profiles.some(profile => profile.api_key_configured) ? [id] : [],
  ));
}

export function useConfiguredImageModels(editing: boolean) {
  const queries = useQueries({ queries: profileQueries });
  return {
    loading: queries.some(query => query.isPending),
    models: IMAGE_MODEL_CATALOG.flatMap(({ id }, index) => {
      const state = queries[index].isSuccess ? queries[index].data : undefined;
      const profile = state?.profiles.find(p => p.id === state.active_provider_id);
      return profile && isConfiguredImageProfile(id, profile, editing)
        ? [{ model: id, provider: profile.name }]
        : [];
    }),
  };
}
