use super::{api_error, network_error};
use crate::{credentials::CredentialUpdate, db::Database, error::AppError};
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, time::Duration};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DiscoveryRequest {
    protocol: String,
    base_url: String,
    saved_id: Option<String>,
    credential_update: CredentialUpdate,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AvailableModel {
    id: String,
    image_input: Option<bool>,
}

fn invalid(code: &str) -> AppError {
    AppError::Validation {
        message: code.into(),
    }
}

impl DiscoveryRequest {
    pub(crate) fn prepare(self, db: &Database) -> Result<(Url, bool, String), AppError> {
        super::protocol_settings(&self.protocol)?;
        let anthropic = self.protocol == "anthropic";
        let base = self.base_url.trim().trim_end_matches('/');
        let mut url = Url::parse(base).map_err(|_| invalid("modelListUrl"))?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(invalid("modelListUrl"));
        }
        let path = format!(
            "{}{}",
            url.path().trim_end_matches('/'),
            if anthropic { "/v1/models" } else { "/models" }
        );
        url.set_path(&path);
        let key = match (&self.credential_update, self.saved_id) {
            (CredentialUpdate::Keep, Some(id)) => {
                let saved = super::config::read_llm_configs(db)?
                    .into_iter()
                    .find(|c| c.id == id)
                    .ok_or_else(|| invalid("modelListCredential"))?;
                if saved.protocol != self.protocol
                    || saved.base_url.trim().trim_end_matches('/') != base
                {
                    return Err(invalid("modelListCredential"));
                }
                saved.api_key
            }
            _ => self.credential_update.apply("")?,
        };
        Ok((url, anthropic, key))
    }
}

#[derive(Deserialize)]
struct Page {
    data: Vec<Entry>,
    has_more: Option<bool>,
    last_id: Option<String>,
}

#[derive(Deserialize)]
struct Entry {
    id: String,
    input_modalities: Option<Vec<String>>,
    capabilities: Option<serde_json::Value>,
}

pub(crate) async fn fetch(
    url: Url,
    anthropic: bool,
    key: String,
) -> Result<Vec<AvailableModel>, AppError> {
    let client = Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| network_error(url.as_str(), &e))?;
    let mut models = vec![];
    let mut seen = HashSet::new();
    let mut cursor = None;
    let mut cursors = HashSet::new();
    let mut remaining_bytes = 4 * 1024 * 1024;
    for _ in 0..32 {
        let mut req = client.get(url.clone());
        if anthropic {
            req = req
                .header("anthropic-version", "2023-06-01")
                .query(&[("limit", "100")]);
            if !key.is_empty() {
                req = req.header("x-api-key", &key);
            }
            if let Some(id) = &cursor {
                req = req.query(&[("after_id", id)]);
            }
        } else if !key.is_empty() {
            req = req.bearer_auth(&key);
        }
        let mut response = req
            .send()
            .await
            .map_err(|e| network_error(url.as_str(), &e))?;
        if !response.status().is_success() {
            return Err(api_error(url.as_str(), response.status().as_u16()));
        }
        let mut body = vec![];
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|e| network_error(url.as_str(), &e))?
        {
            if chunk.len() > remaining_bytes {
                return Err(invalid("modelListInvalid"));
            }
            remaining_bytes -= chunk.len();
            body.extend_from_slice(&chunk);
        }
        let page: Page = serde_json::from_slice(&body).map_err(|_| invalid("modelListInvalid"))?;
        for entry in page.data {
            if (!key.is_empty() && entry.id.contains(&key))
                || entry.id.trim().is_empty()
                || entry.id.len() > 512
                || entry.id.chars().any(char::is_control)
            {
                continue;
            }
            if seen.insert(entry.id.clone()) {
                let image_input = entry
                    .input_modalities
                    .map(|inputs| inputs.iter().any(|v| v == "image"))
                    .or_else(|| {
                        entry
                            .capabilities
                            .as_ref()?
                            .pointer("/image_input/supported")?
                            .as_bool()
                    });
                models.push(AvailableModel {
                    id: entry.id,
                    image_input,
                });
            }
        }
        if !anthropic || page.has_more != Some(true) {
            return Ok(models);
        }
        let next = page
            .last_id
            .filter(|s| !s.is_empty() && cursors.insert(s.clone()))
            .ok_or_else(|| invalid("modelListInvalid"))?;
        cursor = Some(next);
    }
    Err(invalid("modelListInvalid"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};

    #[tokio::test]
    async fn reads_provider_models_and_only_infers_capability_from_metadata() {
        for anthropic in [false, true] {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let address = listener.local_addr().unwrap();
            let server = tokio::spawn(async move {
                let replies = if anthropic {
                    vec![
                        json!({"data":[{"id":"vision","capabilities":{"image_input":{"supported":true}}}],"has_more":true,"last_id":"vision"}),
                        json!({"data":[{"id":"unknown"}],"has_more":false}),
                    ]
                } else {
                    vec![
                        json!({"data":[{"id":"vision","input_modalities":["text","image"]},{"id":"writer","input_modalities":["text"]},{"id":"unknown"},{"id":"vision"},{"id":"fixture-secret"}]}),
                    ]
                };
                for (page, body) in replies.into_iter().enumerate() {
                    let (mut stream, _) = listener.accept().await.unwrap();
                    let mut lines = BufReader::new(&mut stream).lines();
                    let mut headers = String::new();
                    while let Some(line) = lines.next_line().await.unwrap() {
                        if line.is_empty() {
                            break;
                        }
                        headers.push_str(&line.to_ascii_lowercase());
                        headers.push('\n');
                    }
                    if anthropic {
                        assert!(headers.starts_with("get /v1/models?limit=100"));
                        assert!(headers.contains("x-api-key: fixture-secret"));
                        if page > 0 {
                            assert!(headers.contains("after_id=vision"));
                        }
                    } else {
                        assert!(headers.starts_with("get /models "));
                        assert!(headers.contains("authorization: bearer fixture-secret"));
                    }
                    let payload = body.to_string();
                    stream.write_all(format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",payload.len()).as_bytes()).await.unwrap();
                }
            });
            let dir = crate::storage::temporary(&std::env::temp_dir(), "discovery-test").unwrap();
            let db = Database::open(&dir.0.join("library.db")).unwrap();
            let request = DiscoveryRequest {
                protocol: if anthropic { "anthropic" } else { "openai" }.into(),
                base_url: format!("http://{address}/"),
                saved_id: None,
                credential_update: CredentialUpdate::Replace {
                    value: "fixture-secret".into(),
                },
            };
            let (url, mode, key) = request.prepare(&db).unwrap();
            let models = fetch(url, mode, key).await.unwrap();
            server.await.unwrap();
            assert_eq!(models.len(), if anthropic { 2 } else { 3 });
            assert_eq!(models[0].image_input, Some(true));
            assert_eq!(models.last().unwrap().image_input, None);
            if !anthropic {
                assert_eq!(models[1].image_input, Some(false));
            }
        }
    }

    #[test]
    fn stored_key_is_bound_to_saved_address_and_protocol() {
        let dir = crate::storage::temporary(&std::env::temp_dir(), "discovery-key").unwrap();
        let db = Database::open(&dir.0.join("library.db")).unwrap();
        db.run_migrations().unwrap();
        let saved = crate::models::LlmConfig {
            id: "vision".into(),
            name: "Vision".into(),
            protocol: "openai".into(),
            model: "vision".into(),
            base_url: "https://service.test/v1/".into(),
            api_key: "fixture".into(),
            enabled: false,
            capability: "multimodal".into(),
        };
        super::super::config::validate_and_store_llm_configs(&db, vec![saved]).unwrap();
        let prepare = |base: &str, protocol: &str| {
            DiscoveryRequest {
                protocol: protocol.into(),
                base_url: base.into(),
                saved_id: Some("vision".into()),
                credential_update: CredentialUpdate::Keep,
            }
            .prepare(&db)
        };
        assert_eq!(
            prepare("https://service.test/v1", "openai").unwrap().2,
            "fixture"
        );
        assert!(prepare("https://different.test/v1", "openai").is_err());
        assert!(prepare("https://service.test/v2", "openai").is_err());
        assert!(prepare("https://service.test/v1", "anthropic").is_err());
    }
}
