use crate::error::AppError;
use crate::llm::{api_error, network_error, LlmClient};
use crate::models::LlmConfig;
use async_trait::async_trait;
use base64::Engine;
use std::time::Duration;

const ANTHROPIC_MAX_TOKENS: u32 = 4096;
const ANTHROPIC_API_VERSION: &str = "2023-06-01";

pub struct AnthropicLlmClient {
    client: reqwest::Client,
    config: LlmConfig,
    effort: super::effort::Effort,
}

impl AnthropicLlmClient {
    pub fn with_timeout(config: &LlmConfig, timeout_secs: u64) -> Result<Self, AppError> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(timeout_secs))
            .build()
            .map_err(|e| network_error("", &e))?;
        Ok(Self {
            client,
            config: config.clone(),
            effort: Default::default(),
        })
    }

    fn request(&self, url: &str) -> reqwest::RequestBuilder {
        self.client
            .post(url)
            .header("x-api-key", &self.config.api_key)
            .header("anthropic-version", ANTHROPIC_API_VERSION)
            .header("Content-Type", "application/json")
    }

    fn payload(
        &self,
        system_prompt: &str,
        user_message: &str,
        images: &[super::ImageData],
    ) -> (String, serde_json::Value) {
        let url = format!("{}/v1/messages", self.config.base_url.trim_end_matches('/'));

        let mut content = vec![serde_json::json!({"type": "text", "text": user_message})];
        for img in images {
            let b64 = base64::engine::general_purpose::STANDARD.encode(&img.data);
            content.push(serde_json::json!({
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": img.media_type,
                    "data": b64
                }
            }));
        }

        let content = if images.is_empty() {
            serde_json::Value::String(user_message.to_owned())
        } else {
            content.into()
        };
        let mut body = serde_json::json!({
            "model": self.config.model,
            "system": system_prompt,
            "messages": [{"role": "user", "content": content}],
            "max_tokens": ANTHROPIC_MAX_TOKENS
        });

        self.effort.apply(&mut body, true);
        (url, body)
    }

    /// Send an HTTP request with one retry on 5xx server errors and network errors.
    async fn send_request(
        &self,
        url: &str,
        body: &serde_json::Value,
    ) -> Result<(u16, String), AppError> {
        let mut last_error = None;
        for attempt in 0..2u8 {
            if attempt > 0 {
                log::warn!(
                    "Anthropic LLM request failed, retrying (attempt {})...",
                    attempt + 1
                );
                tokio::time::sleep(std::time::Duration::from_millis(300)).await;
            }
            match self.execute_request(url, body).await {
                Ok((status, body_text)) if status < 500 || attempt >= 1 => {
                    return Ok((status, body_text));
                }
                Ok((status, _)) => {
                    last_error = Some(api_error(url, status));
                }
                Err(e @ AppError::Network { .. }) => {
                    if attempt >= 1 {
                        return Err(e);
                    }
                    last_error = Some(e);
                }
                Err(e) => return Err(e),
            }
        }
        Err(last_error.unwrap())
    }

    async fn execute_request(
        &self,
        url: &str,
        body: &serde_json::Value,
    ) -> Result<(u16, String), AppError> {
        let response = self
            .request(url)
            .json(body)
            .send()
            .await
            .map_err(|e| network_error(url, &e))?;

        let status = response.status().as_u16();
        let body_text = response.text().await.map_err(|e| network_error(url, &e))?;

        Ok((status, body_text))
    }
}

#[async_trait]
impl LlmClient for AnthropicLlmClient {
    fn set_effort(&mut self, effort: super::effort::Effort) {
        self.effort = effort;
    }
    async fn chat(&self, system_prompt: &str, user_message: &str) -> Result<String, AppError> {
        self.chat_with_images(system_prompt, user_message, &[])
            .await
    }

    async fn chat_with_output(
        &self,
        system: &str,
        message: &str,
        images: &[super::ImageData],
        emit: super::stream::Output<'_>,
    ) -> Result<String, AppError> {
        let (url, body) = self.payload(system, message, images);
        super::stream::request(self.request(&url), &url, body, emit).await
    }

    async fn chat_with_images(
        &self,
        system_prompt: &str,
        user_message: &str,
        images: &[super::ImageData],
    ) -> Result<String, AppError> {
        let (url, body) = self.payload(system_prompt, user_message, images);
        let (status, body_text) = self.send_request(&url, &body).await?;

        if status >= 400 {
            return Err(api_error(&url, status));
        }

        let parsed: serde_json::Value =
            serde_json::from_str(&body_text).map_err(|_| api_error(&url, status))?;

        parsed["content"][0]["text"]
            .as_str()
            .map(|s| s.to_string())
            .ok_or_else(|| api_error(&url, status))
    }
}
