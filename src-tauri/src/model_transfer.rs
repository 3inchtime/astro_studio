use crate::{
    db::Database,
    llm::{
        self, config,
        design::Role,
        effort::{self, Effort},
    },
    model_catalog::CATALOG,
    model_registry::default_endpoint_settings_for_model,
    models::*,
    provider_diagnostics::validated_url,
    providers, storage,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeSet, HashSet},
    fs::File,
    io::Read,
    path::Path,
    sync::Mutex,
};
use tauri::State;

const FORMAT: &str = "astro-studio/model-config";
const MAX_BYTES: u64 = 4 * 1024 * 1024;
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct ImageGroup {
    model: String,
    providers: ModelProviderProfilesState,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Service {
    config: LlmConfig,
    effort: Effort,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Bundle {
    format: String,
    version: u32,
    image_model: String,
    images: Vec<ImageGroup>,
    services: Vec<Service>,
    layout: Option<String>,
    modeling: Option<String>,
}

#[derive(Serialize)]
pub(crate) struct Preview {
    token: String,
    providers: usize,
    services: usize,
    keys: usize,
    origins: BTreeSet<String>,
}

fn implicit_default(model: &str, state: &ModelProviderProfilesState) -> bool {
    matches!(&state.profiles[..], [p] if p.id == DEFAULT_PROVIDER_ID
            && p.name == DEFAULT_PROVIDER_NAME && p.api_key.is_empty()
            && p.endpoint_settings == default_endpoint_settings_for_model(model))
}

impl Bundle {
    fn collect(db: &Database, include_keys: bool) -> Result<Self> {
        let mut images = Vec::new();
        for model in CATALOG.image_ids() {
            let mut providers =
                providers::read_model_provider_profiles_state(db, model).map_err(|_| "read")?;
            if providers.profiles.is_empty() || implicit_default(model, &providers) {
                continue;
            }
            if !include_keys {
                for p in &mut providers.profiles {
                    p.api_key.clear();
                }
            }
            images.push(ImageGroup {
                model: model.into(),
                providers,
            });
        }
        images.sort_by(|a, b| a.model.cmp(&b.model));
        let mut services = Vec::new();
        for mut config in config::read_llm_configs(db).map_err(|_| "read")? {
            if !include_keys {
                config.api_key.clear();
            }
            let effort =
                effort::preference(db, &config.id, &config.model, None).map_err(|_| "read")?;
            services.push(Service { config, effort });
        }
        let selection = |role: Role| -> Result<_> {
            Ok(role
                .selection(db)
                .map_err(|_| "read")?
                .filter(|id| services.iter().any(|s| s.config.id == *id)))
        };
        Ok(Self {
            format: FORMAT.into(),
            version: 1,
            image_model: providers::current_image_model(db).map_err(|_| "read")?,
            images,
            layout: selection(Role::Layout)?,
            modeling: selection(Role::Modeling)?,
            services,
        })
    }

    fn validate(&mut self) -> Result<Preview> {
        if self.format != FORMAT || self.version != 1 {
            return Err("version");
        }
        let known = |id: &str| CATALOG.image_model(id).is_some_and(|m| m.id == id);
        if !known(&self.image_model) {
            return Err("invalid");
        }
        if self.images.is_empty() && self.services.is_empty() {
            return Err("empty");
        }
        let mut preview = Preview {
            token: uuid::Uuid::new_v4().to_string(),
            providers: 0,
            services: self.services.len(),
            keys: 0,
            origins: BTreeSet::new(),
        };
        let mut models = HashSet::new();
        let mut add_url = |value: &str| -> Result<()> {
            let url = validated_url(value).map_err(|_| "invalid")?;
            preview.origins.insert(url.origin().ascii_serialization());
            Ok(())
        };
        for group in &mut self.images {
            let model = &group.model;
            let state = &mut group.providers;
            if !known(model)
                || !models.insert(model.as_str())
                || !state
                    .profiles
                    .iter()
                    .any(|p| p.id == state.active_provider_id)
            {
                return Err("invalid");
            }
            for p in &state.profiles {
                let e = &p.endpoint_settings;
                if p.id.trim() != p.id
                    || p.name.trim().is_empty()
                    || !matches!(
                        e.mode.as_str(),
                        ENDPOINT_MODE_BASE_URL | ENDPOINT_MODE_FULL_URL
                    )
                {
                    return Err("invalid");
                }
                for url in [&e.base_url, &e.generation_url, &e.edit_url] {
                    if !url.is_empty() {
                        validated_url(url).map_err(|_| "invalid")?;
                    }
                }
            }
            *state = providers::normalize_provider_profiles_state(model, state.clone())
                .map_err(|_| "invalid")?;
            for p in &state.profiles {
                let e = &p.endpoint_settings;
                if e.mode == ENDPOINT_MODE_BASE_URL {
                    add_url(&e.base_url)?;
                } else {
                    add_url(&e.generation_url)?;
                    add_url(&e.edit_url)?;
                }
                preview.providers += 1;
                preview.keys += usize::from(!p.api_key.is_empty());
            }
        }
        let configs: Vec<_> = self.services.iter().map(|s| s.config.clone()).collect();
        config::validate_configs(&configs).map_err(|_| "invalid")?;
        for c in &configs {
            let protocol = llm::protocol_settings(&c.protocol).map_err(|_| "invalid")?;
            add_url(llm::resolved_base_url(c, protocol))?;
            preview.keys += usize::from(!c.api_key.trim().is_empty());
        }
        for id in [&self.layout, &self.modeling].into_iter().flatten() {
            if !configs.iter().any(|c| c.id == *id) {
                return Err("invalid");
            }
        }
        if preview.providers + preview.services > 1024 {
            return Err("large");
        }
        Ok(preview)
    }

    fn write(&mut self, path: &Path) -> Result<Preview> {
        if !path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        {
            return Err("write");
        }
        let preview = self.validate()?;
        let bytes = serde_json::to_vec_pretty(&self).map_err(|_| "write")?;
        if bytes.len() as u64 > MAX_BYTES {
            return Err("large");
        }
        let options = std::fs::OpenOptions::new();
        #[cfg(unix)]
        let options = {
            use std::os::unix::fs::OpenOptionsExt;
            let mut options = options;
            options.mode(0o600);
            options
        };
        storage::atomic_write_with_options(path, &bytes, options).map_err(|_| "write")?;
        Ok(preview)
    }

    fn read(path: &Path) -> Result<(Preview, Self)> {
        let mut bytes = Vec::new();
        let file = File::open(path).map_err(|_| "read")?;
        if !file.metadata().map_err(|_| "read")?.is_file() {
            return Err("invalid");
        }
        file.take(MAX_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|_| "read")?;
        if bytes.len() as u64 > MAX_BYTES {
            return Err("large");
        }
        let mut bundle: Self = serde_json::from_slice(&bytes).map_err(|_| "invalid")?;
        Ok((bundle.validate()?, bundle))
    }

    fn apply(self, db: &Database) -> Result<String> {
        let mut collections = Vec::new();
        let mut settings = Vec::new();
        if !self.images.is_empty() {
            settings.push((SETTING_IMAGE_MODEL.into(), self.image_model.clone()));
        }
        for group in self.images {
            let model = &group.model;
            let local =
                providers::read_model_provider_profiles_state(db, model).map_err(|_| "read")?;
            let mut profiles = if implicit_default(model, &local) {
                vec![]
            } else {
                local.profiles
            };
            for mut p in group.providers.profiles {
                let active = p.id == group.providers.active_provider_id;
                let id = merge_id(&p.id, |id| {
                    profiles.iter().find(|q| q.id == id).map(|q| {
                        q.name == p.name
                            && q.endpoint_settings == p.endpoint_settings
                            && q.api_key == p.api_key
                    })
                });
                if active {
                    settings.push((providers::model_active_provider_key(model), id.clone()));
                }
                if !profiles.iter().any(|q| q.id == id) {
                    p.id = id;
                    profiles.push(p);
                }
            }
            collections.push((
                providers::model_provider_profiles_key(model),
                serde_json::to_string(&profiles).map_err(|_| "write")?,
            ));
        }
        if !self.services.is_empty() {
            let mut configs = config::read_llm_configs(db).map_err(|_| "read")?;
            let mut imported = HashSet::new();
            let mut layout = String::new();
            let mut modeling = String::new();
            for service in self.services {
                let mut c = service.config;
                let id = merge_id(&c.id, |id| {
                    configs.iter().find(|q| q.id == id).map(|q| {
                        q.name == c.name
                            && q.protocol == c.protocol
                            && q.model == c.model
                            && q.capability == c.capability
                            && q.base_url == c.base_url
                            && q.api_key == c.api_key
                    })
                });
                if self.layout.as_ref() == Some(&c.id) {
                    layout.clone_from(&id);
                }
                if self.modeling.as_ref() == Some(&c.id) {
                    modeling.clone_from(&id);
                }
                settings.push((
                    effort::key(&id, &c.model),
                    serde_json::to_string(&service.effort).map_err(|_| "write")?,
                ));
                imported.insert(id.clone());
                c.id = id;
                if let Some(old) = configs.iter_mut().find(|q| q.id == c.id) {
                    *old = c;
                } else {
                    configs.push(c);
                }
            }
            // Keep unrelated services available for selection without exceeding optimizer limits.
            if config::validate_configs(&configs).is_err() {
                for c in &mut configs {
                    if !imported.contains(&c.id) {
                        c.enabled = false;
                    }
                }
                config::validate_configs(&configs).map_err(|_| "invalid")?;
            }
            settings.push((Role::Layout.key().into(), layout));
            settings.push((Role::Modeling.key().into(), modeling));
            collections.push((
                SETTING_LLM_CONFIGS.into(),
                serde_json::to_string(&configs).map_err(|_| "write")?,
            ));
        }
        let selected = if settings.iter().any(|(k, _)| k == SETTING_IMAGE_MODEL) {
            self.image_model
        } else {
            providers::current_image_model(db).map_err(|_| "read")?
        };
        db.write_credential_batch(&collections, &settings, &HashSet::new())
            .map_err(|_| "write")?;
        Ok(selected)
    }
}

// Keep existing IDs stable for queued jobs. A different endpoint must never inherit
// a local secret. Re-importing the same file reuses the previously imported ID.
fn merge_id(base: &str, matches: impl Fn(&str) -> Option<bool>) -> String {
    let mut id = base.to_owned();
    let mut i = 1;
    while matches(&id) == Some(false) {
        id = format!("{base}-import-{i}");
        i += 1;
    }
    id
}

#[derive(Default)]
pub(crate) struct PendingImport(Mutex<Option<(String, Bundle)>>);

#[tauri::command]
pub(crate) async fn export_model_config(
    db: State<'_, Database>,
    include_keys: bool,
) -> Result<Option<Preview>> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .set_file_name(if include_keys {
            "Astro-Models-WITH-KEYS.json"
        } else {
            "Astro-Models.json"
        })
        .save_file()
        .await
    else {
        return Ok(None);
    };
    let _permit = storage::global_gate().maintain().map_err(|_| "busy")?;
    Bundle::collect(&db, include_keys)?
        .write(file.path())
        .map(Some)
}

#[tauri::command]
pub(crate) async fn inspect_model_config(
    pending: State<'_, PendingImport>,
) -> Result<Option<Preview>> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("JSON", &["json"])
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    let (preview, bundle) = Bundle::read(file.path())?;
    *pending.0.lock().map_err(|_| "busy")? = Some((preview.token.clone(), bundle));
    Ok(Some(preview))
}

#[tauri::command(async)]
pub(crate) fn finish_model_import(
    db: State<'_, Database>,
    pending: State<'_, PendingImport>,
    token: String,
    confirm: bool,
) -> Result<Option<String>> {
    let mut slot = pending.0.lock().map_err(|_| "busy")?;
    let (_, bundle) = slot.take_if(|(id, _)| id == &token).ok_or("invalid")?;
    if !confirm {
        return Ok(None);
    }
    let _permit = storage::global_gate().maintain().map_err(|_| "busy")?;
    bundle.apply(&db).map(Some)
}

#[cfg(test)]
mod tests;
