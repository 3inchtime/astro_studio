use crate::config::ApiConfig;
use crate::image_engines::{gemini, openai};
use crate::model_catalog::{ImageModelSpec, ImageProtocol, CATALOG};
use crate::models::*;
use reqwest::header;
use reqwest::multipart::{Form, Part};
use serde_json::Value;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

/// Aggregate raw provider response bound, shared with durable recovery artifacts.
pub(crate) const MAX_PROVIDER_RESPONSE_BODY_BYTES: usize = 256 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum RetryAfterHint {
    DelaySeconds(u64),
    HttpDate(chrono::DateTime<chrono::Utc>),
    Invalid,
}

pub(crate) fn parse_retry_after(value: Option<&str>) -> Option<RetryAfterHint> {
    let value = value?;
    if !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_digit()) {
        return Some(
            value
                .parse::<u64>()
                .map(RetryAfterHint::DelaySeconds)
                .unwrap_or(RetryAfterHint::Invalid),
        );
    }

    Some(
        httpdate::parse_http_date(value)
            .map(|date| RetryAfterHint::HttpDate(chrono::DateTime::<chrono::Utc>::from(date)))
            .unwrap_or(RetryAfterHint::Invalid),
    )
}

fn retry_after_from_headers(headers: &reqwest::header::HeaderMap) -> Option<RetryAfterHint> {
    match headers.get(header::RETRY_AFTER) {
        None => None,
        Some(value) => value
            .to_str()
            .ok()
            .and_then(|value| parse_retry_after(Some(value)))
            .or(Some(RetryAfterHint::Invalid)),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct EngineCallError {
    pub(crate) code: String,
    pub(crate) sanitized_message: String,
    pub(crate) retry_after: Option<RetryAfterHint>,
    pub(crate) safe_to_retry: bool,
    pub(crate) outcome_ambiguous: bool,
}

impl EngineCallError {
    pub(crate) fn from_http_status(status: u16, retry_after: Option<RetryAfterHint>) -> Self {
        let retry_hint_valid = retry_after != Some(RetryAfterHint::Invalid);
        let (code, message, status_retryable) = match status {
            429 => (
                "rate_limited",
                "The image provider rate limit was reached",
                true,
            ),
            500..=599 => (
                "provider_unavailable",
                "The image provider is temporarily unavailable",
                true,
            ),
            _ => (
                "request_rejected",
                "The image provider rejected the request",
                false,
            ),
        };

        Self {
            code: code.to_string(),
            sanitized_message: message.to_string(),
            retry_after,
            safe_to_retry: status_retryable && retry_hint_valid,
            outcome_ambiguous: false,
        }
    }

    pub(crate) fn network_before_response() -> Self {
        Self {
            code: "network_before_response".to_string(),
            sanitized_message: "The image provider could not be reached".to_string(),
            retry_after: None,
            safe_to_retry: true,
            outcome_ambiguous: false,
        }
    }

    pub(crate) fn provider_outcome_unknown(_detail: &str) -> Self {
        Self {
            code: "provider_outcome_unknown".to_string(),
            sanitized_message: "The image provider outcome could not be confirmed".to_string(),
            retry_after: None,
            safe_to_retry: false,
            outcome_ambiguous: true,
        }
    }

    pub(crate) fn request_rejected() -> Self {
        Self {
            code: "request_rejected".to_string(),
            sanitized_message: "The image request is invalid".to_string(),
            retry_after: None,
            safe_to_retry: false,
            outcome_ambiguous: false,
        }
    }

    pub(crate) fn provider_configuration_invalid() -> Self {
        Self {
            code: "provider_configuration_invalid".to_string(),
            sanitized_message: "The image provider configuration is invalid".to_string(),
            retry_after: None,
            safe_to_retry: false,
            outcome_ambiguous: false,
        }
    }

    fn with_provider_error(mut self, value: &Value) -> Self {
        let error = value.get("error").unwrap_or(value);
        if error["code"] == "moderation_blocked" {
            self.code = "moderation_blocked".into();
            self.safe_to_retry = false;
            self.sanitized_message =
                "The image provider blocked this request under its moderation policy.".into();
        } else if error["type"] == "image_generation_user_error" {
            self.code = "image_parameters_rejected".into();
            self.safe_to_retry = false;
            self.sanitized_message = "The provider rejected the image settings. Reduce GIF frames, dimensions, or image count and retry.".into();
        }
        self
    }

    fn from_send_error(error: &reqwest::Error) -> Self {
        if error.is_timeout() {
            Self::provider_outcome_unknown("provider request timed out")
        } else if error.is_connect() {
            Self::network_before_response()
        } else if error.is_builder() {
            Self::request_rejected()
        } else {
            Self::provider_outcome_unknown("provider request did not complete")
        }
    }
}

/// Incremental SSE parser. Only completed images enter the durable response;
/// partial images are ephemeral progress and never become recoverable output.
#[derive(Default)]
struct ImageEventStream {
    pending: Vec<u8>,
    completed: Vec<Value>,
    total_bytes: usize,
}
impl ImageEventStream {
    fn push(&mut self, chunk: &[u8]) -> Result<Vec<Value>, EngineCallError> {
        self.total_bytes = self.total_bytes.saturating_add(chunk.len());
        if self.total_bytes > MAX_PROVIDER_RESPONSE_BODY_BYTES {
            return Err(EngineCallError::provider_outcome_unknown(
                "stream too large",
            ));
        }
        self.pending.extend_from_slice(chunk);
        let mut partials = Vec::new();
        loop {
            let boundary = self
                .pending
                .windows(2)
                .position(|b| b == b"\n\n")
                .map(|n| (n, 2))
                .into_iter()
                .chain(
                    self.pending
                        .windows(4)
                        .position(|b| b == b"\r\n\r\n")
                        .map(|n| (n, 4)),
                )
                .min_by_key(|v| v.0);
            let Some((end, separator)) = boundary else {
                break;
            };
            let frame: Vec<u8> = self.pending.drain(..end + separator).collect();
            let frame = std::str::from_utf8(&frame)
                .map_err(|_| EngineCallError::provider_outcome_unknown("invalid stream UTF8"))?;
            let data = frame
                .lines()
                .filter_map(|line| line.strip_prefix("data:"))
                .map(str::trim_start)
                .collect::<Vec<_>>()
                .join("\n");
            if data.is_empty() || data == "[DONE]" {
                continue;
            }
            let value: Value = serde_json::from_str(&data)
                .map_err(|_| EngineCallError::provider_outcome_unknown("invalid stream JSON"))?;
            let kind = value.get("type").and_then(Value::as_str).unwrap_or("");
            if kind == "error" || kind.ends_with(".error") || value.get("error").is_some() {
                return Err(EngineCallError::request_rejected().with_provider_error(&value));
            }
            if matches!(
                kind,
                "image_generation.partial_image" | "image_edit.partial_image"
            ) {
                if value.get("b64_json").and_then(Value::as_str).is_some() {
                    partials.push(value);
                }
            } else if matches!(kind, "image_generation.completed" | "image_edit.completed") {
                if let Some(data) = value.get("data").and_then(Value::as_array) {
                    self.completed.extend(data.iter().cloned());
                } else if value.get("b64_json").and_then(Value::as_str).is_some() {
                    self.completed.push(value);
                } else {
                    return Err(EngineCallError::provider_outcome_unknown(
                        "completed stream missing image",
                    ));
                }
            }
        }
        Ok(partials)
    }
    fn finish(self) -> Result<String, EngineCallError> {
        if self.completed.is_empty() || !self.pending.iter().all(u8::is_ascii_whitespace) {
            return Err(EngineCallError::provider_outcome_unknown(
                "stream incomplete",
            ));
        }
        Ok(serde_json::json!({"data":self.completed}).to_string())
    }
}

/// Complete raw body from exactly one successful provider submission.
///
/// Intentionally does not implement `Debug` or `Serialize`: provider bodies may
/// contain sensitive URLs and belong only to the response-artifact boundary.
pub(crate) struct ProviderAttemptBody {
    pub(crate) body_text: String,
    pub(crate) requested_image_count: u8,
}

/// Immutable, already-validated source image for one edit provider attempt.
///
/// The bytes deliberately have no pathname-based fallback, and this type does
/// not implement `Debug` or `Serialize` because source images may be private.
#[derive(Clone)]
pub struct PreparedEditImage {
    file_name: String,
    mime_type: String,
    bytes: Vec<u8>,
}

impl std::fmt::Debug for PreparedEditImage {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("PreparedEditImage([private])")
    }
}

impl PreparedEditImage {
    pub(crate) fn new(file_name: String, bytes: Vec<u8>) -> Self {
        let mime_type = openai::mime_type_for_path(&file_name).to_string();
        Self {
            file_name,
            mime_type,
            bytes,
        }
    }

    pub(crate) fn file_name(&self) -> &str {
        &self.file_name
    }

    pub(crate) fn mime_type(&self) -> &str {
        &self.mime_type
    }

    pub(crate) fn bytes(&self) -> &[u8] {
        &self.bytes
    }
}

#[async_trait::async_trait]
pub trait ImageEngine: Send + Sync {
    async fn generate(
        &self,
        model: &str,
        api_key: &str,
        endpoint_url: &str,
        prompt: &str,
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError>;

    async fn edit(
        &self,
        model: &str,
        api_key: &str,
        endpoint_url: &str,
        prompt: &str,
        source_images: &[PreparedEditImage],
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError>;
}

#[derive(Clone)]
pub struct GptImageEngine {
    app: Arc<std::sync::OnceLock<tauri::AppHandle>>,
    client: reqwest::Client,
    edit_client: reqwest::Client,
    download_client: reqwest::Client,
}

struct SafeDownloadDnsResolver;

impl reqwest::dns::Resolve for SafeDownloadDnsResolver {
    fn resolve(&self, name: reqwest::dns::Name) -> reqwest::dns::Resolving {
        let host = name.as_str().to_string();
        Box::pin(async move {
            let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host.as_str(), 0))
                .await
                .map_err(|error| -> Box<dyn std::error::Error + Send + Sync> { Box::new(error) })?
                .collect();
            GptImageEngine::validate_resolved_download_addrs(&addrs)?;
            Ok(Box::new(addrs.into_iter()) as reqwest::dns::Addrs)
        })
    }
}

impl GptImageEngine {
    pub(crate) fn attach_app(&self, app: tauri::AppHandle) {
        let _ = self.app.set(app);
    }
    pub fn new(config: &ApiConfig) -> Result<Self, String> {
        let timeout_secs = Self::normalize_timeout_secs(config.timeout_secs);
        let client = Self::build_client(timeout_secs)?;
        let edit_client = Self::build_client(None)?;
        let download_client = Self::build_download_client()?;

        Ok(Self {
            app: Arc::new(std::sync::OnceLock::new()),
            client,
            edit_client,
            download_client,
        })
    }

    fn normalize_timeout_secs(timeout_secs: u64) -> Option<u64> {
        match timeout_secs {
            0 | 120 => None,
            seconds => Some(seconds.max(1)),
        }
    }

    fn build_client(timeout_secs: Option<u64>) -> Result<reqwest::Client, String> {
        Self::build_client_with_proxy_policy(timeout_secs, false)
    }

    fn build_client_with_proxy_policy(
        timeout_secs: Option<u64>,
        disable_proxy: bool,
    ) -> Result<reqwest::Client, String> {
        let mut builder = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never());
        if disable_proxy {
            builder = builder.no_proxy();
        }
        if let Some(timeout_secs) = timeout_secs {
            builder = builder.timeout(Duration::from_secs(timeout_secs));
        }
        builder
            .build()
            .map_err(|_| "Failed to build image provider HTTP client".to_string())
    }

    fn build_download_client() -> Result<reqwest::Client, String> {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .no_proxy()
            .dns_resolver(Arc::new(SafeDownloadDnsResolver))
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                if attempt.previous().len() >= 3
                    || GptImageEngine::validate_download_url(attempt.url().as_str()).is_err()
                {
                    attempt.stop()
                } else {
                    attempt.follow()
                }
            }))
            .build()
            .map_err(|error| format!("Failed to build safe image download client: {error}"))
    }

    async fn read_attempt_response(
        &self,
        mut response: reqwest::Response,
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError> {
        let status = response.status();
        let retry_after = retry_after_from_headers(response.headers());
        if !status.is_success() {
            let mut error = EngineCallError::from_http_status(status.as_u16(), retry_after);
            // Never publish provider-supplied prose or secrets; keep actionable,
            // allowlisted image error categories while disabling unsafe retries.
            let mut body = Vec::new();
            while let Ok(Some(chunk)) = response.chunk().await {
                if body.len() + chunk.len() > 64 * 1024 {
                    break;
                }
                body.extend_from_slice(&chunk);
            }
            if let Ok(value) = serde_json::from_slice::<Value>(&body) {
                error = error.with_provider_error(&value);
            }
            return Err(error);
        }

        let requested_image_count = options.image_count;
        if response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.starts_with("text/event-stream"))
        {
            let mut decoder = ImageEventStream::default();
            while let Some(chunk) = response
                .chunk()
                .await
                .map_err(|_| EngineCallError::provider_outcome_unknown("stream read failed"))?
            {
                for partial in decoder.push(&chunk)? {
                    if let (Some(app), Some(scope)) = (self.app.get(), &options.progress_context) {
                        use tauri::Emitter;
                        let _ = app.emit("generation:partial", serde_json::json!({"generation_id":scope.generation_id,"client_request_id":scope.client_request_id,"job_id":scope.job_id,"project_id":scope.project_id,"conversation_id":scope.conversation_id,"document_id":scope.document_id,"partial_image_index":partial["partial_image_index"],"b64_json":partial["b64_json"],"output_format":options.output_format}));
                    }
                }
            }
            return Ok(ProviderAttemptBody {
                body_text: decoder.finish()?,
                requested_image_count,
            });
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| EngineCallError::provider_outcome_unknown("response body read failed"))?
        {
            if bytes.len().saturating_add(chunk.len()) > MAX_PROVIDER_RESPONSE_BODY_BYTES {
                return Err(EngineCallError::provider_outcome_unknown(
                    "response body exceeds storage bound",
                ));
            }
            bytes.extend_from_slice(&chunk);
        }
        let body_text = String::from_utf8(bytes)
            .map_err(|_| EngineCallError::provider_outcome_unknown("response body is not UTF8"))?;
        Ok(ProviderAttemptBody {
            body_text,
            requested_image_count,
        })
    }

    async fn request_gemini_images(
        &self,
        model: ImageModelSpec<'_>,
        api_key: &str,
        endpoint_url: &str,
        prompt: &str,
        source_images: &[PreparedEditImage],
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError> {
        let inline_images = source_images
            .iter()
            .map(|image| gemini::GeminiInlineImage {
                mime_type: image.mime_type().to_string(),
                data: base64::Engine::encode(
                    &base64::engine::general_purpose::STANDARD,
                    image.bytes(),
                ),
            })
            .collect::<Vec<_>>();
        let mut request_body = gemini::build_request_body(prompt, &inline_images, options);
        if model.profile.parameter_capabilities.resolutions.len() == 1 {
            if let Some(config) = request_body["generationConfig"]["imageConfig"].as_object_mut() {
                config.remove("imageSize");
            }
        }
        let response = self
            .client
            .post(openai::image_endpoint_url(endpoint_url))
            .header("x-goog-api-key", api_key)
            .header("Content-Type", "application/json")
            .json(&request_body)
            .send()
            .await
            .map_err(|error| EngineCallError::from_send_error(&error))?;

        self.read_attempt_response(response, options).await
    }

    async fn request_interaction_images(
        &self,
        model: ImageModelSpec<'_>,
        api_key: &str,
        endpoint_url: &str,
        prompt: &str,
        sources: &[PreparedEditImage],
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError> {
        let body = crate::image_engines::native::build_request(model, prompt, sources, options);
        let request = self
            .client
            .post(endpoint_url)
            .json(&body)
            .header("x-goog-api-key", api_key);
        let request = if let Some(revision) = model.api_revision {
            request.header("Api-Revision", revision)
        } else {
            request
        };
        let response = request
            .send()
            .await
            .map_err(|error| EngineCallError::from_send_error(&error))?;
        self.read_attempt_response(response, options).await
    }

    pub(crate) async fn decode_images_from_response(
        &self,
        body_text: &str,
        is_cancelled: &(dyn Fn() -> bool + Send + Sync),
    ) -> Result<Vec<Vec<u8>>, String> {
        if let Ok(api_response) = serde_json::from_str::<OpenAiImageResponse>(body_text) {
            let mut images = Vec::new();
            for data in &api_response.data {
                if is_cancelled() {
                    return Err("Image response decoding was cancelled".to_string());
                }
                if let Some(encoded) = &data.b64_json {
                    let bytes =
                        base64::Engine::decode(&base64::engine::general_purpose::STANDARD, encoded)
                            .map_err(|_| "Provider image data was not valid base64".to_string())?;
                    images.push(bytes);
                    continue;
                }

                if let Some(image_url) = &data.url {
                    images.push(self.download_image(image_url, is_cancelled).await?);
                }
            }
            if !images.is_empty() {
                return Ok(images);
            }
        }

        let value: Value = serde_json::from_str(body_text)
            .map_err(|_| "Provider response was not valid JSON".to_string())?;
        if value.get("steps").is_some() {
            return crate::image_engines::native::parse_interaction_images(&value, is_cancelled);
        }
        gemini::parse_images_with_cancellation(&value, is_cancelled)
            .map_err(|_| "Provider response did not include decodable image data".to_string())
    }

    fn build_edit_form(
        model: &str,
        prompt: &str,
        options: &GptImageRequestOptions,
        source_images: &[PreparedEditImage],
    ) -> Result<Form, EngineCallError> {
        let mut form = Form::new();
        for (key, value) in openai::build_edit_text_fields(model, prompt, options) {
            form = form.text(key, value);
        }
        for image in source_images {
            let part = Part::bytes(image.bytes().to_vec())
                .file_name(image.file_name().to_string())
                .mime_str(image.mime_type())
                .map_err(|_| EngineCallError::request_rejected())?;
            form = form.part(openai::edit_image_part_field_name(), part);
        }
        if let Some(overlay) = &options.prepared_overlay {
            let field = if options
                .advanced_options
                .as_ref()
                .is_some_and(|a| a.markup_path.is_some())
            {
                "markup"
            } else {
                "mask"
            };
            let part = Part::bytes(overlay.bytes().to_vec())
                .file_name(overlay.file_name().to_string())
                .mime_str("image/png")
                .map_err(|_| EngineCallError::request_rejected())?;
            form = form.part(field, part);
        }
        Ok(form)
    }

    const MAX_DOWNLOAD_IMAGE_BYTES: u64 = 32 * 1024 * 1024;

    fn validate_download_url(url: &str) -> Result<reqwest::Url, String> {
        let parsed =
            reqwest::Url::parse(url).map_err(|_| "Image download URL is invalid".to_string())?;
        if parsed.scheme() != "https" {
            return Err("Image download URL must use https".to_string());
        }
        let host = parsed
            .host_str()
            .ok_or_else(|| "Image download URL must include a host".to_string())?;
        if host.eq_ignore_ascii_case("localhost") {
            return Err("Image download URL host is not allowed".to_string());
        }
        let ip_host = host.trim_start_matches('[').trim_end_matches(']');
        if ip_host.parse::<IpAddr>().is_ok_and(Self::is_blocked_ip) {
            return Err("Image download URL IP is not allowed".to_string());
        }
        Ok(parsed)
    }

    fn is_blocked_ip(ip: IpAddr) -> bool {
        match ip {
            IpAddr::V4(ip) => {
                ip.is_private()
                    || ip.is_loopback()
                    || ip.is_link_local()
                    || ip.is_unspecified()
                    || ip.is_broadcast()
                    || ip.is_multicast()
                    || ip == Ipv4Addr::new(169, 254, 169, 254)
            }
            IpAddr::V6(ip) => {
                ip.is_loopback()
                    || ip.is_unspecified()
                    || ip.is_multicast()
                    || Self::is_ipv6_unique_local(ip)
                    || Self::is_ipv6_unicast_link_local(ip)
            }
        }
    }

    fn is_ipv6_unique_local(ip: Ipv6Addr) -> bool {
        (ip.segments()[0] & 0xfe00) == 0xfc00
    }

    fn is_ipv6_unicast_link_local(ip: Ipv6Addr) -> bool {
        (ip.segments()[0] & 0xffc0) == 0xfe80
    }

    fn validate_resolved_download_addrs(addrs: &[SocketAddr]) -> Result<(), String> {
        if addrs.is_empty() {
            return Err("Image download host did not resolve".to_string());
        }
        if addrs
            .iter()
            .any(|address| Self::is_blocked_ip(address.ip()))
        {
            return Err("Image download host resolved to a blocked IP".to_string());
        }
        Ok(())
    }

    fn validate_downloaded_image(
        bytes: &[u8],
        content_type: Option<&str>,
        reported_size: u64,
    ) -> Result<(), String> {
        if reported_size > Self::MAX_DOWNLOAD_IMAGE_BYTES
            || bytes.len() as u64 > Self::MAX_DOWNLOAD_IMAGE_BYTES
        {
            return Err("Downloaded image is too large".to_string());
        }
        let content_type = content_type
            .and_then(|value| value.split(';').next())
            .map(str::trim)
            .map(str::to_ascii_lowercase)
            .ok_or_else(|| "Downloaded image is missing its media type".to_string())?;
        if !content_type.starts_with("image/") {
            return Err("Downloaded image has an unsupported media type".to_string());
        }
        if !Self::has_image_magic(bytes) {
            return Err("Downloaded content is not a supported image".to_string());
        }
        Ok(())
    }

    fn has_image_magic(bytes: &[u8]) -> bool {
        bytes.starts_with(b"\x89PNG\r\n\x1a\n")
            || bytes.starts_with(b"\xff\xd8\xff")
            || bytes.starts_with(b"GIF87a")
            || bytes.starts_with(b"GIF89a")
            || (bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP")
            || (bytes.len() >= 12 && &bytes[4..12] == b"ftypavif")
    }

    async fn download_image(
        &self,
        url: &str,
        is_cancelled: &(dyn Fn() -> bool + Send + Sync),
    ) -> Result<Vec<u8>, String> {
        if is_cancelled() {
            return Err("Image response decoding was cancelled".to_string());
        }
        let url = Self::validate_download_url(url)?;
        let mut response = self
            .download_client
            .get(url)
            .send()
            .await
            .map_err(|_| "Image download failed".to_string())?;
        if !response.status().is_success() {
            return Err("Image download was rejected".to_string());
        }
        let content_type = response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .map(str::to_string);
        if response
            .content_length()
            .is_some_and(|size| size > Self::MAX_DOWNLOAD_IMAGE_BYTES)
        {
            return Err("Downloaded image is too large".to_string());
        }

        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| "Image download failed".to_string())?
        {
            if is_cancelled() {
                return Err("Image response decoding was cancelled".to_string());
            }
            bytes.extend_from_slice(&chunk);
            if bytes.len() as u64 > Self::MAX_DOWNLOAD_IMAGE_BYTES {
                return Err("Downloaded image is too large".to_string());
            }
        }
        if is_cancelled() {
            return Err("Image response decoding was cancelled".to_string());
        }
        Self::validate_downloaded_image(&bytes, content_type.as_deref(), bytes.len() as u64)?;
        Ok(bytes)
    }
}

impl GptImageEngine {
    async fn submit_images(
        &self,
        model: ImageModelSpec<'_>,
        api_key: &str,
        endpoint: &str,
        prompt: &str,
        sources: &[PreparedEditImage],
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError> {
        if api_key.is_empty()
            || (model.custom_gateway_only
                && reqwest::Url::parse(endpoint).is_ok_and(|url| {
                    url.host_str()
                        .is_some_and(|host| host.trim_end_matches('.') == "api.openai.com")
                }))
        {
            return Err(EngineCallError::provider_configuration_invalid());
        }
        let mut protocol = model.profile.protocol;
        if protocol == ImageProtocol::GeminiInteractions {
            crate::model_registry::validate_model_options(model, options, sources.len())
                .map_err(|_| EngineCallError::request_rejected())?;
            // A full Gemini RPC URL selects the wire format for this provider profile.
            if reqwest::Url::parse(endpoint)
                .is_ok_and(|url| url.path().ends_with(":generateContent"))
            {
                protocol = ImageProtocol::GeminiGenerateContent;
            }
        }
        match protocol {
            ImageProtocol::GeminiGenerateContent => {
                return self
                    .request_gemini_images(model, api_key, endpoint, prompt, sources, options)
                    .await
            }
            ImageProtocol::GeminiInteractions => {
                return self
                    .request_interaction_images(model, api_key, endpoint, prompt, sources, options)
                    .await
            }
            ImageProtocol::OpenaiImages => {}
        }

        let url = openai::image_endpoint_url(endpoint);
        let request = if sources.is_empty() {
            self.client
                .post(url)
                .json(&openai::build_generation_request_body(
                    model.provider_model_id,
                    prompt,
                    options,
                ))
        } else {
            self.edit_client.post(url).multipart(Self::build_edit_form(
                model.provider_model_id,
                prompt,
                options,
                sources,
            )?)
        };
        let response = request
            .bearer_auth(api_key)
            .send()
            .await
            .map_err(|error| EngineCallError::from_send_error(&error))?;
        self.read_attempt_response(response, options).await
    }
}

#[async_trait::async_trait]
impl ImageEngine for GptImageEngine {
    async fn generate(
        &self,
        model: &str,
        api_key: &str,
        endpoint_url: &str,
        prompt: &str,
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError> {
        let model = CATALOG
            .image_model(model)
            .ok_or_else(EngineCallError::request_rejected)?;
        self.submit_images(model, api_key, endpoint_url, prompt, &[], options)
            .await
    }

    async fn edit(
        &self,
        model: &str,
        api_key: &str,
        endpoint_url: &str,
        prompt: &str,
        source_images: &[PreparedEditImage],
        options: &GptImageRequestOptions,
    ) -> Result<ProviderAttemptBody, EngineCallError> {
        let model = CATALOG
            .image_model(model)
            .ok_or_else(EngineCallError::request_rejected)?;
        if source_images.is_empty() || !model.profile.supports_edit {
            return Err(EngineCallError::request_rejected());
        }
        self.submit_images(model, api_key, endpoint_url, prompt, source_images, options)
            .await
    }
}

#[cfg(test)]
pub(crate) async fn read_complete_http_request(stream: &mut tokio::net::TcpStream) -> Vec<u8> {
    use tokio::io::AsyncReadExt;

    tokio::time::timeout(Duration::from_secs(2), async {
        let mut request = Vec::new();
        loop {
            if let Some(header_end) = request
                .windows(4)
                .position(|window| window == b"\r\n\r\n")
                .map(|index| index + 4)
            {
                let headers = String::from_utf8_lossy(&request[..header_end]);
                let content_length = headers.lines().find_map(|line| {
                    let (name, value) = line.split_once(':')?;
                    name.eq_ignore_ascii_case("content-length")
                        .then(|| value.trim().parse::<usize>().ok())
                        .flatten()
                });
                if content_length.is_some_and(|length| request.len() >= header_end + length) {
                    return request;
                }
            }
            if request.len() > 1024 * 1024 {
                panic!("test HTTP request exceeded bound");
            }
            let mut chunk = [0_u8; 4096];
            let read = stream.read(&mut chunk).await.expect("read HTTP request");
            if read == 0 {
                return request;
            }
            request.extend_from_slice(&chunk[..read]);
        }
    })
    .await
    .expect("complete request read timeout")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    async fn read_http_request(stream: &mut tokio::net::TcpStream) {
        use tokio::io::AsyncReadExt;
        let mut request = vec![0; 32 * 1024];
        let _ = tokio::time::timeout(Duration::from_secs(2), stream.read(&mut request))
            .await
            .expect("request read timeout")
            .expect("read request");
    }

    fn error_from_attempt(result: Result<ProviderAttemptBody, EngineCallError>) -> EngineCallError {
        match result {
            Err(error) => error,
            Ok(_) => panic!("provider attempt unexpectedly succeeded"),
        }
    }

    fn test_options(image_count: u8) -> GptImageRequestOptions {
        GptImageRequestOptions {
            advanced_options: None,
            prepared_overlay: None,
            progress_context: None,
            aspect_ratio: None,
            resolution: None,
            size: DEFAULT_IMAGE_SIZE.to_string(),
            quality: DEFAULT_IMAGE_QUALITY.to_string(),
            background: DEFAULT_IMAGE_BACKGROUND.to_string(),
            output_format: DEFAULT_OUTPUT_FORMAT.to_string(),
            output_compression: DEFAULT_OUTPUT_COMPRESSION,
            moderation: DEFAULT_IMAGE_MODERATION.to_string(),
            input_fidelity: DEFAULT_INPUT_FIDELITY.to_string(),
            stream: DEFAULT_IMAGE_STREAM,
            partial_images: DEFAULT_PARTIAL_IMAGES,
            image_count,
        }
    }

    fn local_test_engine(timeout_secs: Option<u64>) -> GptImageEngine {
        GptImageEngine {
            app: Arc::new(std::sync::OnceLock::new()),
            client: GptImageEngine::build_client_with_proxy_policy(timeout_secs, true)
                .expect("build local test client"),
            edit_client: GptImageEngine::build_client_with_proxy_policy(timeout_secs, true)
                .expect("build local edit test client"),
            download_client: GptImageEngine::build_download_client()
                .expect("build local download client"),
        }
    }

    fn prepared_test_image(bytes: Vec<u8>) -> PreparedEditImage {
        PreparedEditImage::new("source.png".to_string(), bytes)
    }

    #[test]
    fn provider_errors_preserve_retry_after_shape_and_ambiguity() {
        let seconds = EngineCallError::from_http_status(429, Some(RetryAfterHint::DelaySeconds(3)));
        assert_eq!(seconds.code, "rate_limited");
        assert_eq!(seconds.retry_after, Some(RetryAfterHint::DelaySeconds(3)));
        assert!(seconds.safe_to_retry);
        assert!(!seconds.outcome_ambiguous);

        let date = chrono::DateTime::parse_from_rfc2822("Wed, 21 Oct 2015 07:28:00 GMT")
            .expect("parse HTTP date")
            .with_timezone(&chrono::Utc);
        assert_eq!(
            parse_retry_after(Some("Wed, 21 Oct 2015 07:28:00 GMT")),
            Some(RetryAfterHint::HttpDate(date))
        );
        assert_eq!(
            parse_retry_after(Some("definitely-not-a-delay")),
            Some(RetryAfterHint::Invalid)
        );
        assert_eq!(parse_retry_after(None), None);

        let unknown = EngineCallError::provider_outcome_unknown("connection reset");
        assert_eq!(unknown.code, "provider_outcome_unknown");
        assert!(!unknown.safe_to_retry);
        assert!(unknown.outcome_ambiguous);
        assert!(!unknown.sanitized_message.contains("connection reset"));
    }

    #[test]
    fn invalid_retry_after_does_not_authorize_retry() {
        let error = EngineCallError::from_http_status(429, Some(RetryAfterHint::Invalid));
        assert!(!error.safe_to_retry);
        assert_eq!(error.retry_after, Some(RetryAfterHint::Invalid));
    }

    #[test]
    fn retry_after_accepts_all_http_date_wire_formats() {
        for value in [
            "Sun, 06 Nov 1994 08:49:37 GMT",
            "Sunday, 06-Nov-94 08:49:37 GMT",
            "Sun Nov  6 08:49:37 1994",
        ] {
            assert!(
                matches!(
                    parse_retry_after(Some(value)),
                    Some(RetryAfterHint::HttpDate(_))
                ),
                "expected an HTTP date for {value}"
            );
        }
    }

    #[tokio::test]
    async fn openai_and_gemini_generate_submit_once_and_return_short_raw_response() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        for model in ["gpt-image-2", "nano-banana-2"] {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
                .await
                .expect("bind test server");
            let address = listener.local_addr().expect("server address");
            let submissions = Arc::new(AtomicUsize::new(0));
            let observed_submissions = Arc::clone(&submissions);
            let server = tokio::spawn(async move {
                while let Ok(Ok((mut stream, _))) =
                    tokio::time::timeout(Duration::from_millis(300), listener.accept()).await
                {
                    observed_submissions.fetch_add(1, Ordering::SeqCst);
                    let mut request = vec![0; 8192];
                    let _ = stream.read(&mut request).await.expect("read request");
                    let body = r#"{"data":[{"b64_json":"not-decoded-here"}]}"#;
                    let response = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    stream
                        .write_all(response.as_bytes())
                        .await
                        .expect("write response");
                }
            });

            let engine = local_test_engine(Some(2));
            let result = engine
                .generate(
                    model,
                    "secret-key",
                    &format!("http://{address}/images/generations"),
                    "draw one image",
                    &test_options(2),
                )
                .await
                .expect("raw provider response");

            assert_eq!(result.requested_image_count, 2);
            assert!(result.body_text.contains("not-decoded-here"));
            server.await.expect("join server");
            assert_eq!(submissions.load(Ordering::SeqCst), 1, "model {model}");
        }
    }

    #[tokio::test]
    async fn image26_sse_response_decodes_only_completed_image() {
        use tokio::io::AsyncWriteExt;
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let request = read_complete_http_request(&mut stream).await;
            assert!(String::from_utf8_lossy(&request).contains("\"stream\":true"));
            let body="data: {\"type\":\"image_generation.partial_image\",\"b64_json\":\"cA==\",\"partial_image_index\":0}\n\ndata: {\"type\":\"image_generation.completed\",\"b64_json\":\"Zg==\"}\n\n";
            let headers=format!("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",body.len());
            stream.write_all(headers.as_bytes()).await.unwrap();
            for chunk in body.as_bytes().chunks(7) {
                stream.write_all(chunk).await.unwrap();
            }
        });
        let engine = local_test_engine(Some(2));
        let mut options = test_options(1);
        options.stream = true;
        options.partial_images = 1;
        let response = engine
            .generate(
                ENGINE_GPT_IMAGE_26_FLARE,
                "test-key",
                &format!("http://{address}/images/generations"),
                "draw",
                &options,
            )
            .await
            .unwrap();
        let decoded = engine
            .decode_images_from_response(&response.body_text, &|| false)
            .await
            .unwrap();
        assert_eq!(decoded, vec![b"f".to_vec()]);
        server.await.unwrap();
    }

    #[tokio::test]
    async fn provider_generate_and_edit_never_follow_307_redirects() {
        use tokio::io::AsyncWriteExt;

        for (model, edit) in [
            ("gpt-image-2", false),
            ("nano-banana-2", false),
            ("gpt-image-2", true),
            ("nano-banana-2", true),
        ] {
            let redirect_target = tokio::net::TcpListener::bind("127.0.0.1:0")
                .await
                .expect("bind redirect target");
            let target_address = redirect_target.local_addr().expect("target address");
            let target_calls = Arc::new(AtomicUsize::new(0));
            let observed_target_calls = Arc::clone(&target_calls);
            let target_task = tokio::spawn(async move {
                if let Ok(Ok((mut stream, _))) =
                    tokio::time::timeout(Duration::from_millis(400), redirect_target.accept()).await
                {
                    observed_target_calls.fetch_add(1, Ordering::SeqCst);
                    read_http_request(&mut stream).await;
                    let body = r#"{"data":[]}"#;
                    let response = format!(
                        "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    stream
                        .write_all(response.as_bytes())
                        .await
                        .expect("write redirect target response");
                }
            });

            let origin = tokio::net::TcpListener::bind("127.0.0.1:0")
                .await
                .expect("bind redirect origin");
            let origin_address = origin.local_addr().expect("origin address");
            let origin_calls = Arc::new(AtomicUsize::new(0));
            let observed_origin_calls = Arc::clone(&origin_calls);
            let origin_task = tokio::spawn(async move {
                let (mut stream, _) = origin.accept().await.expect("accept origin request");
                observed_origin_calls.fetch_add(1, Ordering::SeqCst);
                read_http_request(&mut stream).await;
                let response = format!(
                    "HTTP/1.1 307 Temporary Redirect\r\nLocation: http://{target_address}/paid-replay\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                );
                stream
                    .write_all(response.as_bytes())
                    .await
                    .expect("write redirect response");
            });

            let engine = local_test_engine(Some(2));
            let endpoint = format!("http://{origin_address}/paid-call");
            let result = if edit {
                let prepared = prepared_test_image(b"\x89PNG\r\n\x1a\nsource".to_vec());
                engine
                    .edit(
                        model,
                        "secret-key",
                        &endpoint,
                        "edit image",
                        &[prepared],
                        &test_options(1),
                    )
                    .await
            } else {
                engine
                    .generate(
                        model,
                        "secret-key",
                        &endpoint,
                        "draw image",
                        &test_options(1),
                    )
                    .await
            };
            let error = error_from_attempt(result);
            assert_eq!(error.code, "request_rejected", "model={model} edit={edit}");
            origin_task.await.expect("join redirect origin");
            target_task.await.expect("join redirect target");
            assert_eq!(origin_calls.load(Ordering::SeqCst), 1);
            assert_eq!(
                target_calls.load(Ordering::SeqCst),
                0,
                "model={model} edit={edit}"
            );
        }
    }

    #[tokio::test]
    async fn prepared_edit_bytes_survive_source_deletion_and_are_submitted_once() {
        use tokio::io::AsyncWriteExt;

        let root = std::env::temp_dir().join(format!(
            "astro-studio-prepared-edit-bytes-test-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&root).expect("create prepared edit root");
        let source_path = root.join("source.png");
        let original = b"\x89PNG\r\n\x1a\nowned-source-bytes".to_vec();
        std::fs::write(&source_path, &original).expect("write prepared source");
        let prepared = prepared_test_image(std::fs::read(&source_path).expect("read source once"));
        std::fs::remove_file(&source_path).expect("delete source before engine call");

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind prepared edit server");
        let address = listener.local_addr().expect("prepared edit address");
        let submissions = Arc::new(AtomicUsize::new(0));
        let observed_submissions = Arc::clone(&submissions);
        let expected_bytes = original.clone();
        let server = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.expect("accept prepared edit");
            observed_submissions.fetch_add(1, Ordering::SeqCst);
            let request = read_complete_http_request(&mut stream).await;
            assert!(
                request
                    .windows(expected_bytes.len())
                    .any(|window| window == expected_bytes),
                "multipart request must contain the immutable prepared bytes"
            );
            let body = r#"{"data":[]}"#;
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            stream
                .write_all(response.as_bytes())
                .await
                .expect("write prepared edit response");
        });

        let engine = local_test_engine(Some(2));
        let result = engine
            .edit(
                "gpt-image-2",
                "secret-key",
                &format!("http://{address}/images/edits"),
                "edit source",
                &[prepared],
                &test_options(1),
            )
            .await
            .expect("engine consumes prepared bytes without reopening source");
        assert_eq!(result.requested_image_count, 1);
        server.await.expect("join prepared edit server");
        assert_eq!(submissions.load(Ordering::SeqCst), 1);
        std::fs::remove_dir_all(root).ok();
    }

    #[tokio::test]
    async fn transport_failures_distinguish_connect_timeout_and_truncated_success() {
        use tokio::io::AsyncWriteExt;

        let refused = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind refused address");
        let refused_address = refused.local_addr().expect("refused address");
        drop(refused);
        let refused_engine = local_test_engine(None);
        let refused_error = error_from_attempt(
            refused_engine
                .generate(
                    "gpt-image-2",
                    "secret-key",
                    &format!("http://{refused_address}/refused"),
                    "draw image",
                    &test_options(1),
                )
                .await,
        );
        assert_eq!(refused_error.code, "network_before_response");
        assert!(refused_error.safe_to_retry);
        assert!(!refused_error.outcome_ambiguous);

        let engine = local_test_engine(Some(1));

        let stalled = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind stalled server");
        let stalled_address = stalled.local_addr().expect("stalled address");
        let stalled_task = tokio::spawn(async move {
            let (mut stream, _) = stalled.accept().await.expect("accept stalled request");
            read_http_request(&mut stream).await;
            tokio::time::sleep(Duration::from_millis(1300)).await;
        });
        let stalled_error = error_from_attempt(
            engine
                .generate(
                    "gpt-image-2",
                    "secret-key",
                    &format!("http://{stalled_address}/stalled"),
                    "draw image",
                    &test_options(1),
                )
                .await,
        );
        assert_eq!(stalled_error.code, "provider_outcome_unknown");
        assert!(!stalled_error.safe_to_retry);
        assert!(stalled_error.outcome_ambiguous);
        stalled_task.await.expect("join stalled server");

        let truncated = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind truncated server");
        let truncated_address = truncated.local_addr().expect("truncated address");
        let truncated_task = tokio::spawn(async move {
            let (mut stream, _) = truncated.accept().await.expect("accept truncated request");
            read_http_request(&mut stream).await;
            stream
                .write_all(
                    b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\nConnection: close\r\n\r\nshort",
                )
                .await
                .expect("write truncated response");
        });
        let truncated_error = error_from_attempt(
            engine
                .generate(
                    "gpt-image-2",
                    "secret-key",
                    &format!("http://{truncated_address}/truncated"),
                    "draw image",
                    &test_options(1),
                )
                .await,
        );
        assert_eq!(truncated_error.code, "provider_outcome_unknown");
        assert!(!truncated_error.safe_to_retry);
        assert!(truncated_error.outcome_ambiguous);
        truncated_task.await.expect("join truncated server");
    }

    #[tokio::test]
    async fn http_status_attempts_preserve_retry_policy_without_resubmission() {
        use tokio::io::AsyncWriteExt;

        for (status, retry_after, code, retryable, expected_retry_after) in [
            (
                429,
                Some("4"),
                "rate_limited",
                true,
                Some(RetryAfterHint::DelaySeconds(4)),
            ),
            (503, None, "provider_unavailable", true, None),
            (400, None, "request_rejected", false, None),
        ] {
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
                .await
                .expect("bind status server");
            let address = listener.local_addr().expect("status address");
            let calls = Arc::new(AtomicUsize::new(0));
            let observed_calls = Arc::clone(&calls);
            let task = tokio::spawn(async move {
                let (mut stream, _) = listener.accept().await.expect("accept status request");
                observed_calls.fetch_add(1, Ordering::SeqCst);
                read_http_request(&mut stream).await;
                let retry_header = retry_after
                    .map(|value| format!("Retry-After: {value}\r\n"))
                    .unwrap_or_default();
                let response = format!(
                    "HTTP/1.1 {status} Error\r\n{retry_header}Content-Length: 2\r\nConnection: close\r\n\r\n{{}}"
                );
                stream
                    .write_all(response.as_bytes())
                    .await
                    .expect("write status response");
            });
            let engine = local_test_engine(Some(2));
            let error = error_from_attempt(
                engine
                    .generate(
                        "gpt-image-2",
                        "secret-key",
                        &format!("http://{address}/status"),
                        "draw image",
                        &test_options(1),
                    )
                    .await,
            );
            assert_eq!(error.code, code);
            assert_eq!(error.safe_to_retry, retryable);
            assert_eq!(error.retry_after, expected_retry_after);
            assert!(!error.outcome_ambiguous);
            task.await.expect("join status server");
            assert_eq!(calls.load(Ordering::SeqCst), 1);
        }
    }

    #[test]
    fn download_url_validation_rejects_unsafe_literal_hosts() {
        for url in [
            "http://example.com/image.png",
            "https://localhost/image.png",
            "https://127.0.0.1/image.png",
            "https://10.0.0.5/image.png",
            "https://172.16.0.5/image.png",
            "https://192.168.1.5/image.png",
            "https://169.254.169.254/latest/meta-data",
            "https://[::1]/image.png",
            "https://[fc00::1]/image.png",
            "https://[fe80::1]/image.png",
        ] {
            assert!(
                GptImageEngine::validate_download_url(url).is_err(),
                "{url} should be rejected"
            );
        }
    }

    #[test]
    fn download_url_validation_allows_public_https_literal_hosts() {
        assert!(GptImageEngine::validate_download_url("https://example.com/image.png").is_ok());
        assert!(GptImageEngine::validate_download_url("https://93.184.216.34/image.png").is_ok());
        assert!(GptImageEngine::validate_download_url(
            "https://[2606:2800:220:1:248:1893:25c8:1946]/image.png"
        )
        .is_ok());
    }

    #[test]
    fn download_dns_validation_rejects_private_resolved_addresses() {
        let addrs = [
            SocketAddr::from(([127, 0, 0, 1], 443)),
            SocketAddr::from(([192, 168, 1, 10], 443)),
            SocketAddr::from(([169, 254, 169, 254], 443)),
        ];
        for address in addrs {
            assert!(GptImageEngine::validate_resolved_download_addrs(&[address]).is_err());
        }
    }

    #[test]
    fn download_dns_validation_allows_public_resolved_addresses() {
        assert!(
            GptImageEngine::validate_resolved_download_addrs(&[SocketAddr::from((
                [93, 184, 216, 34],
                443,
            ))])
            .is_ok()
        );
    }

    #[test]
    fn download_client_build_does_not_fall_back_to_default_client() {
        assert!(GptImageEngine::build_download_client().is_ok());
    }

    #[test]
    fn image_download_validation_rejects_size_type_and_magic_mismatches() {
        let png = b"\x89PNG\r\n\x1a\nrest";
        assert!(GptImageEngine::validate_downloaded_image(
            png,
            Some("image/png"),
            GptImageEngine::MAX_DOWNLOAD_IMAGE_BYTES + 1
        )
        .is_err());
        assert!(GptImageEngine::validate_downloaded_image(
            png,
            Some("application/json"),
            png.len() as u64
        )
        .is_err());
        assert!(
            GptImageEngine::validate_downloaded_image(b"not an image", Some("image/png"), 12)
                .is_err()
        );
        assert!(GptImageEngine::validate_downloaded_image(
            png,
            Some("image/png"),
            png.len() as u64
        )
        .is_ok());
    }

    #[tokio::test]
    async fn response_decoder_checks_cancellation_between_image_items() {
        let engine = local_test_engine(Some(2));
        let body = serde_json::json!({
            "data": [
                { "b64_json": "aW1hZ2UtMQ==" },
                { "b64_json": "aW1hZ2UtMg==" }
            ]
        })
        .to_string();
        let checks = AtomicUsize::new(0);
        let result = engine
            .decode_images_from_response(&body, &|| checks.fetch_add(1, Ordering::SeqCst) >= 1)
            .await;

        assert!(result.is_err());
        assert!(checks.load(Ordering::SeqCst) >= 2);
    }

    #[tokio::test]
    async fn manifest_extension_uses_existing_adapter_and_provider_id() {
        use crate::model_catalog::{ModelCatalog, MANIFEST_JSON};
        use tokio::io::AsyncWriteExt;

        let mut manifest: Value = serde_json::from_str(MANIFEST_JSON).unwrap();
        let extension: Value = serde_json::from_str(include_str!(
            "../../shared/fixtures/image-model-extension.json"
        ))
        .unwrap();
        manifest["imageModels"]
            .as_object_mut()
            .unwrap()
            .extend(extension.as_object().unwrap().clone());
        let catalog = ModelCatalog::parse(&manifest.to_string()).unwrap();
        let model = catalog.image_model("former-fixture-id").unwrap();
        assert_eq!(model.id, "fixture-interactions");
        let mut options = test_options(1);
        options.output_format = "webp".into();
        assert!(crate::model_registry::validate_model_options(model, &options, 1).is_err());
        options.output_format = "jpeg".into();
        assert!(crate::model_registry::validate_model_options(model, &options, 1).is_ok());

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!(
            "http://{}/images/generations",
            listener.local_addr().unwrap()
        );
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let request = read_complete_http_request(&mut socket).await;
            socket
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}")
                .await
                .unwrap();
            let (_, body) = std::str::from_utf8(&request)
                .unwrap()
                .split_once("\r\n\r\n")
                .unwrap();
            serde_json::from_str::<Value>(body).unwrap()
        });
        local_test_engine(Some(2))
            .submit_images(model, "fixture-key", &url, "fixture", &[], &options)
            .await
            .unwrap();
        let body = server.await.unwrap();
        assert_eq!(body["model"], "provider-fixture-model");
        assert_eq!(body["response_format"]["mime_type"], "image/jpeg");
    }

    #[test]
    fn model_registry_rejects_unsupported_generation_parameter_combinations() {
        use crate::model_registry::validate_request_options;
        let mut options = test_options(1);
        options.resolution = Some("8K".into());
        assert!(validate_request_options("gemini-nano-banana-3", &options, 0).is_err());
        assert!(validate_request_options(ENGINE_NANO_BANANA_21, &options, 0).is_err());
        options.resolution = Some("2K".into());
        options.aspect_ratio = Some("8:1".into());
        assert!(validate_request_options(ENGINE_NANO_BANANA_2, &options, 0).is_ok());
        assert!(validate_request_options(ENGINE_NANO_BANANA_PRO, &options, 0).is_err());
        assert!(validate_request_options(ENGINE_NANO_BANANA, &options, 0).is_err());
        options.aspect_ratio = Some("2:1".into());
        assert!(validate_request_options("gemini-nano-banana-3", &options, 0).is_err());
        options.aspect_ratio = None;
        options.resolution = None;
        options.output_format = "gif".into();
        assert!(validate_request_options(ENGINE_GPT_IMAGE_26_FLARE, &options, 0).is_ok());
        assert!(validate_request_options(ENGINE_GPT_IMAGE_2, &options, 0).is_err());
        assert!(validate_request_options(ENGINE_NANO_BANANA_21, &options, 0).is_err());
        options.background = "transparent".into();
        assert!(validate_request_options(ENGINE_GPT_IMAGE_26_FLARE, &options, 0).is_err());
    }

    #[test]
    fn model_registry_rejects_only_unstorable_nano_banana_geometry() {
        use crate::model_registry::validate_request_options;
        let mut options = test_options(1);
        options.resolution = Some("4K".into());
        for model in [
            ENGINE_NANO_BANANA_2,
            ENGINE_NANO_BANANA_21,
            ENGINE_NANO_BANANA_PRO,
        ] {
            assert!(validate_request_options(model, &options, 0).is_ok());
            assert!(validate_request_options(model, &options, 1).is_err());
            options.aspect_ratio = Some("1:1".into());
            assert!(validate_request_options(model, &options, 1).is_ok());
            for ratio in ["16:9", "9:16"] {
                options.aspect_ratio = Some(ratio.into());
                assert!(validate_request_options(model, &options, 0).is_err());
            }
            options.aspect_ratio = None;
        }
        for ratio in ["16:9", "9:16", "4:1"] {
            options.aspect_ratio = Some(ratio.into());
            assert!(validate_request_options("gemini-nano-banana-3", &options, 0).is_ok());
        }
        for ratio in ["8:1", "1:8"] {
            options.aspect_ratio = Some(ratio.into());
            assert!(validate_request_options("gemini-nano-banana-3", &options, 0).is_err());
            options.resolution = Some("2K".into());
            assert!(validate_request_options("gemini-nano-banana-3", &options, 0).is_ok());
            options.resolution = Some("4K".into());
        }
    }

    #[tokio::test]
    async fn new_provider_protocols_generate_edit_and_recover_without_resubmission() {
        use tokio::io::AsyncWriteExt;
        let banana_3 = "gemini-nano-banana-3";
        for model in [
            ENGINE_GPT_IMAGE_FLARE,
            ENGINE_GPT_IMAGE_SUNBURST,
            ENGINE_NANO_BANANA_21,
            banana_3,
        ] {
            let interactions = model == ENGINE_NANO_BANANA_21 || model == banana_3;
            for editing in [false, true] {
                let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
                let address = listener.local_addr().unwrap();
                let body = if interactions {
                    r#"{"status":"completed","steps":[{"type":"model_output","content":[{"type":"image","mime_type":"image/png","data":"aW1hZ2UtYnl0ZXM="}]}]}"#
                } else {
                    r#"{"data":[{"b64_json":"aW1hZ2UtYnl0ZXM="},{"error":{"code":"blocked"}}]}"#
                };
                let server = tokio::spawn(async move {
                    let (mut socket, _) = listener.accept().await.unwrap();
                    let request = read_complete_http_request(&mut socket).await;
                    let response = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body);
                    socket.write_all(response.as_bytes()).await.unwrap();
                    request
                });
                let engine = local_test_engine(Some(3));
                let mut options = test_options(1);
                if interactions {
                    options.resolution = Some("2K".to_string());
                }
                let url = format!("http://{address}/custom-endpoint");
                let result = if editing {
                    engine
                        .edit(
                            model,
                            "test-key",
                            &url,
                            "draw a lighthouse",
                            &[
                                prepared_test_image(b"source".to_vec()),
                                prepared_test_image(b"second-source".to_vec()),
                            ],
                            &options,
                        )
                        .await
                } else {
                    engine
                        .generate(model, "test-key", &url, "draw a lighthouse", &options)
                        .await
                }
                .unwrap();
                let request = String::from_utf8(server.await.unwrap()).unwrap();
                assert!(request.starts_with("POST /custom-endpoint HTTP/1.1"));
                let (headers, payload) = request.split_once("\r\n\r\n").unwrap();
                let lower_headers = headers.to_ascii_lowercase();
                assert!(lower_headers.contains(if interactions {
                    "x-goog-api-key: test-key"
                } else {
                    "authorization: bearer test-key"
                }));
                assert_eq!(
                    lower_headers.contains("api-revision: 2026-05-20"),
                    model == banana_3,
                );
                if interactions {
                    assert!(headers.contains("application/json"));
                    let json: Value = serde_json::from_str(payload).unwrap();
                    assert_eq!(json["model"], model);
                    assert_eq!(json["store"], false);
                    assert_eq!(json["input"][0]["type"], "text");
                    assert_eq!(json["response_format"]["mime_type"], "image/png");
                    assert!(json.get("generation_config").is_none());
                    assert!(json.get("input_fidelity").is_none());
                    assert_eq!(json["response_format"]["image_size"], "2K");
                    assert_eq!(
                        json["input"].as_array().unwrap().len(),
                        if editing { 3 } else { 1 }
                    );
                }
                // The mock server has closed: decoding a saved response must be entirely local.
                for _ in 0..2 {
                    assert_eq!(
                        engine
                            .decode_images_from_response(&result.body_text, &|| false)
                            .await
                            .unwrap(),
                        vec![b"image-bytes".to_vec()]
                    );
                }
            }
        }
    }

    #[tokio::test]
    async fn banana_3_full_generate_content_endpoint_uses_native_request() {
        use tokio::io::AsyncWriteExt;

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!(
            "http://{}/v1beta/models/gemini-nano-banana-3:generateContent",
            listener.local_addr().unwrap()
        );
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let request = read_complete_http_request(&mut socket).await;
            socket
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}")
                .await
                .unwrap();
            String::from_utf8(request).unwrap()
        });
        let mut options = test_options(1);
        options.resolution = Some("1K".into());
        local_test_engine(Some(2))
            .generate("gemini-nano-banana-3", "test-key", &url, "lamp", &options)
            .await
            .unwrap();
        let request = server.await.unwrap();
        let (headers, body) = request.split_once("\r\n\r\n").unwrap();
        assert!(headers
            .to_ascii_lowercase()
            .contains("x-goog-api-key: test-key"));
        let body: Value = serde_json::from_str(body).unwrap();
        assert_eq!(body["contents"][0]["parts"][0]["text"], "lamp");
        assert_eq!(body["generationConfig"]["imageConfig"]["imageSize"], "1K");
        assert!(body.get("input").is_none());
    }

    #[tokio::test]
    async fn interactions_reject_blocked_empty_malformed_and_cancelled_responses() {
        let engine = local_test_engine(Some(2));
        for body in [
            r#"{"status":"failed","steps":[]}"#,
            r#"{"status":"completed","steps":[]}"#,
            r#"{"status":"completed","steps":[{"type":"model_output","content":[{"type":"image","data":"!invalid"}]}]}"#,
        ] {
            assert!(engine
                .decode_images_from_response(body, &|| false)
                .await
                .is_err());
        }
        let thought_and_result = r#"{"status":"completed","steps":[{"type":"model_output","content":[{"type":"image","is_thought":true,"data":"dGhvdWdodA=="},{"type":"image","data":"cmVzdWx0"}]}]}"#;
        assert_eq!(
            engine
                .decode_images_from_response(thought_and_result, &|| false)
                .await
                .unwrap(),
            vec![b"result".to_vec()]
        );
        assert!(engine
            .decode_images_from_response(thought_and_result, &|| true)
            .await
            .is_err());
    }
}

#[cfg(test)]
mod image26_stream_tests {
    use super::*;
    #[test]
    fn image26_stream_errors_preserve_safe_actionable_categories() {
        for (value, code) in [
            (
                serde_json::json!({"type":"error","code":"moderation_blocked","message":"sk-secret"}),
                "moderation_blocked",
            ),
            (
                serde_json::json!({"type":"error","error":{"type":"image_generation_user_error","message":"sk-secret"}}),
                "image_parameters_rejected",
            ),
        ] {
            let frame = format!("data: {value}\n\n");
            let error = ImageEventStream::default()
                .push(frame.as_bytes())
                .unwrap_err();
            assert_eq!(error.code, code);
            assert!(!error.safe_to_retry);
            assert!(!error.sanitized_message.contains("sk-secret"));
        }
    }
    #[test]
    fn stream_decoder_keeps_final_images_and_rejects_unfinished_streams() {
        let mut decoder = ImageEventStream::default();
        assert!(decoder.push(b"event: image_generation.partial_image\ndata: {\"type\":\"image_generation.partial_image\",\"b64_json\":\"eA==\",\"partial_image_index\":0}\n\n").unwrap()[0]["partial_image_index"] == 0);
        assert!(decoder.finish().is_err());
        let mut decoder = ImageEventStream::default();
        decoder.push(b"event: image_generation.completed\r\ndata: {\"type\":\"image_generation.completed\",\"b64_json\":\"eA==\"}\r\n").unwrap();
        decoder.push(b"\r\n").unwrap();
        let body: Value = serde_json::from_str(&decoder.finish().unwrap()).unwrap();
        assert_eq!(body["data"][0]["b64_json"], "eA==");
    }
}
