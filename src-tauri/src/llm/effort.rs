use crate::{db::Database, error::AppError, models::LlmConfig};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Clone, Copy, Default, Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Effort {
    #[default]
    Default,
    Off,
    Low,
    High,
    Max,
}

pub(crate) fn key(config_id: &str, model: &str) -> String {
    format!("modeling_effort::{}", json!([config_id, model]))
}

pub(crate) fn preference(
    db: &Database,
    config_id: &str,
    model: &str,
    change: Option<Effort>,
) -> Result<Effort, AppError> {
    let key = key(config_id, model);
    if let Some(level) = change {
        db.set_setting(&key, &serde_json::to_string(&level)?)?;
        return Ok(level);
    }
    Ok(db
        .get_setting(&key)?
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default())
}

pub(crate) fn for_config(db: &Database, config: &LlmConfig) -> Result<Effort, AppError> {
    match config.model.as_str() {
        "deepseek-flash" | "deepseek-v4-flash" | "deepseek-v4-pro" => {
            preference(db, &config.id, &config.model, None)
        }
        _ => Ok(Effort::Default),
    }
}
impl Effort {
    pub(super) fn apply(self, body: &mut Value, anthropic: bool) {
        if self == Self::Default {
            return;
        }
        let enabled = self != Self::Off;
        body["thinking"] = json!({"type": if enabled { "enabled" } else { "disabled" }});
        if enabled {
            if anthropic {
                body["output_config"] = json!({"effort": self});
            } else {
                body["reasoning_effort"] = json!(self);
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn effort_uses_protocol_specific_wire_fields_and_an_untouched_default() {
        for anthropic in [true, false] {
            let mut body = json!({});
            Effort::Default.apply(&mut body, anthropic);
            assert_eq!(body, json!({}));
            Effort::Off.apply(&mut body, anthropic);
            assert_eq!(body, json!({"thinking":{"type":"disabled"}}));
            Effort::Max.apply(&mut body, anthropic);
            assert_eq!(body["thinking"]["type"], "enabled");
            assert_eq!(
                if anthropic {
                    &body["output_config"]["effort"]
                } else {
                    &body["reasoning_effort"]
                },
                "max"
            );
        }
    }
}
