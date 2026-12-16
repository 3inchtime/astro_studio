//! Design assignments select a saved service independently of prompt optimization.
use crate::{db::Database, error::AppError, models::LlmConfig};
use serde::Deserialize;

use super::promo::Kind;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Role {
    Layout,
    Modeling,
}

impl Role {
    pub(crate) fn for_proposal(kind: &Kind) -> Self {
        match kind {
            Kind::Model => Self::Modeling,
            Kind::Layout | Kind::Patch => Self::Layout,
        }
    }

    pub(crate) fn key(self) -> &'static str {
        match self {
            Self::Layout => "design_layout_llm_config_id",
            Self::Modeling => "design_modeling_llm_config_id",
        }
    }

    pub(crate) fn selection(self, db: &Database) -> Result<Option<String>, AppError> {
        Ok(db.get_setting(self.key())?.filter(|s| !s.is_empty()))
    }

    pub(crate) fn save(self, db: &Database, id: Option<&str>) -> Result<(), AppError> {
        if let Some(id) = id {
            let configs = super::config::read_llm_configs(db)?;
            self.resolve(&configs, Some(id), false)?;
        }
        db.set_setting(self.key(), id.unwrap_or_default())
    }

    pub(crate) fn request_config(
        self,
        db: &Database,
        has_images: bool,
        pinned: Option<&str>,
    ) -> Result<LlmConfig, AppError> {
        let configs = super::config::read_llm_configs(db)?;
        let selection = self.selection(db)?;
        self.resolve(&configs, pinned.or(selection.as_deref()), has_images)
            .cloned()
    }

    pub(crate) fn resolve<'a>(
        self,
        configs: &'a [LlmConfig],
        selection: Option<&str>,
        has_images: bool,
    ) -> Result<&'a LlmConfig, AppError> {
        let error = |message: &str| AppError::Validation {
            message: message.into(),
        };
        if let Some(id) = selection {
            let config = configs
                .iter()
                .find(|c| c.id == id)
                .ok_or_else(|| error("designLlmUnavailable"))?;
            if has_images && config.capability != "multimodal" {
                return Err(error("designLlmVision"));
            }
            return Ok(config);
        }
        // Preserve the previous routing for libraries that have never chosen a design service.
        let enabled = |capability: &str| {
            configs
                .iter()
                .find(|c| c.enabled && c.capability == capability)
        };
        let default = if has_images {
            enabled("multimodal")
        } else {
            enabled("text").or_else(|| enabled("multimodal"))
        };
        default.ok_or_else(|| error("designLlmAutomaticMissing"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(id: &str, capability: &str, enabled: bool) -> LlmConfig {
        LlmConfig {
            id: id.into(),
            name: id.into(),
            model: id.into(),
            protocol: "openai".into(),
            api_key: String::new(),
            base_url: String::new(),
            capability: capability.into(),
            enabled,
        }
    }

    #[test]
    fn selections_persist_separately_and_can_be_repaired_after_a_service_disappears() {
        let dir = crate::storage::temporary(&std::env::temp_dir(), "design-llm").unwrap();
        let path = dir.0.join("library.db");
        let db = Database::open(&path).unwrap();
        db.run_migrations().unwrap();
        let writer = config("writer", "text", false);
        let vision = config("vision", "multimodal", false);
        let store = super::super::config::validate_and_store_llm_configs;
        store(&db, vec![writer.clone(), vision]).unwrap();
        assert_eq!(Role::Layout.selection(&db).unwrap(), None);
        Role::Layout.save(&db, Some("writer")).unwrap();
        Role::Modeling.save(&db, Some("writer")).unwrap();
        Role::Modeling.save(&db, Some("vision")).unwrap();
        assert_eq!(
            Role::Layout
                .request_config(&db, true, Some("vision"))
                .unwrap()
                .id,
            "vision"
        );
        assert!(Role::Modeling
            .request_config(&db, true, Some("writer"))
            .is_err());
        drop(db);
        let db = Database::open(&path).unwrap();
        assert_eq!(
            Role::Modeling.selection(&db).unwrap().as_deref(),
            Some("vision")
        );
        assert_eq!(
            Role::Layout.selection(&db).unwrap().as_deref(),
            Some("writer")
        );
        store(&db, vec![writer]).unwrap();
        let configs = super::super::config::read_llm_configs(&db).unwrap();
        assert!(Role::Modeling
            .resolve(
                &configs,
                Role::Modeling.selection(&db).unwrap().as_deref(),
                false
            )
            .is_err());
        Role::Modeling.save(&db, None).unwrap();
        assert_eq!(Role::Modeling.selection(&db).unwrap(), None);
        assert_eq!(
            Role::Layout.selection(&db).unwrap().as_deref(),
            Some("writer")
        );
    }

    #[test]
    fn routes_every_proposal_by_purpose_and_keeps_explicit_choices() {
        let configs = [
            config("optimizer", "text", true),
            config("default-vision", "multimodal", true),
            config("writer", "text", false),
            config("geometry", "multimodal", false),
        ];
        for kind in [Kind::Layout, Kind::Patch] {
            let role = Role::for_proposal(&kind);
            assert_eq!(
                role.resolve(&configs, Some("writer"), false).unwrap().id,
                "writer"
            );
            assert_eq!(
                role.resolve(&configs, Some("geometry"), false).unwrap().id,
                "geometry"
            );
            assert_eq!(role.resolve(&configs, None, false).unwrap().id, "optimizer");
            assert!(role.resolve(&configs, Some("writer"), true).is_err());
        }
        for has_images in [true, false] {
            let role = Role::for_proposal(&Kind::Model);
            assert_eq!(
                role.resolve(&configs, Some("geometry"), has_images)
                    .unwrap()
                    .id,
                "geometry"
            );
            assert!(role.resolve(&configs, Some("missing"), has_images).is_err());
            assert_eq!(
                role.resolve(&configs, Some("writer"), has_images).is_err(),
                has_images
            );
        }
        assert_eq!(
            Role::Modeling.resolve(&configs, None, true).unwrap().id,
            "default-vision"
        );
        assert!(Role::Layout.resolve(&[], None, false).is_err());
    }
}
