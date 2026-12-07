use serde::{Deserialize, Serialize};

#[allow(unused_imports)]
pub use crate::prompt_agent::types::{
    PromptAgentMessage, PromptAgentSession, PromptAgentSuggestedParams, PromptAgentTurnResponse,
    SendPromptAgentMessageRequest, StartPromptAgentSessionRequest,
};

pub const ENGINE_GPT_IMAGE_2: &str = "gpt-image-2";
pub const ENGINE_NANO_BANANA_PRO: &str = "nano-banana-pro";
pub const GEMINI_MODEL_NANO_BANANA_PRO: &str = "gemini-3-pro-image";
#[cfg(test)]
mod test_models {
    pub const ENGINE_GPT_IMAGE_26_SUNBURST: &str = "gpt-image-2.6-sunburst";
    pub const ENGINE_GPT_IMAGE_26_FLARE: &str = "gpt-image-2.6-flare";
    pub const ENGINE_GPT_IMAGE_SUNBURST: &str = "gpt-image-2.5-sunburst";
    pub const ENGINE_GPT_IMAGE_FLARE: &str = "gpt-image-2.5-flare";
    pub const ENGINE_NANO_BANANA_21: &str = "gemini-nano-banana-2.1";
    pub const ENGINE_GROK: &str = "grok-imagine-image-2.0";
    pub const ENGINE_SEEDREAM_PRO: &str = "doubao-seedream-5-0-pro-260628";
    pub const ENGINE_SEEDREAM_FLASH: &str = "doubao-seedream-5-0-flash-260915";
    pub const ENGINE_NANO_BANANA: &str = "nano-banana";
    pub const ENGINE_NANO_BANANA_2: &str = "nano-banana-2";
    pub const GEMINI_MODEL_NANO_BANANA: &str = "gemini-2.5-flash-image";
    pub const GEMINI_MODEL_NANO_BANANA_2: &str = "gemini-3.1-flash-image";
}
#[cfg(test)]
pub use test_models::*;

pub const SETTING_IMAGE_MODEL: &str = "image_model";
pub const SETTING_API_KEY: &str = "api_key";
pub const SETTING_BASE_URL: &str = "base_url";
pub const SETTING_ENDPOINT_MODE: &str = "endpoint_mode";
pub const SETTING_GENERATION_URL: &str = "generation_url";
pub const SETTING_EDIT_URL: &str = "edit_url";
pub const SETTING_MODEL_PROVIDER_PROFILES_PREFIX: &str = "model_provider_profiles";
pub const SETTING_MODEL_ACTIVE_PROVIDER_PREFIX: &str = "model_active_provider";
pub const DEFAULT_PROVIDER_ID: &str = "default";
pub const DEFAULT_PROVIDER_NAME: &str = "Default";
#[allow(dead_code)]
pub const NEW_PROVIDER_NAME: &str = "New Provider";
#[cfg(test)]
pub const DEFAULT_GEMINI_MODELS_URL: &str =
    "https://generativelanguage.googleapis.com/v1beta/models";
pub const ENDPOINT_MODE_BASE_URL: &str = "base_url";
pub const ENDPOINT_MODE_FULL_URL: &str = "full_url";
pub const DEFAULT_IMAGE_SIZE: &str = "auto";
pub const DEFAULT_IMAGE_QUALITY: &str = "auto";
pub const DEFAULT_IMAGE_BACKGROUND: &str = "auto";
pub const DEFAULT_OUTPUT_FORMAT: &str = "png";
pub const DEFAULT_OUTPUT_COMPRESSION: u8 = 100;
pub const DEFAULT_IMAGE_MODERATION: &str = "auto";
pub const DEFAULT_INPUT_FIDELITY: &str = "high";
pub const DEFAULT_IMAGE_STREAM: bool = false;
pub const DEFAULT_PARTIAL_IMAGES: u8 = 0;
pub const DEFAULT_IMAGE_COUNT: u8 = 1;
pub const DEFAULT_PAGE_SIZE: i32 = 20;
#[allow(dead_code)]
pub const DEFAULT_GENERATION_JOB_PAGE_LIMIT: i32 = 50;
#[allow(dead_code)]
pub const MAX_GENERATION_JOB_PAGE_LIMIT: i32 = 100;
pub const SETTING_LOG_ENABLED: &str = "log_enabled";
pub const SETTING_LOG_RETENTION_DAYS: &str = "log_retention_days";
pub const DEFAULT_LOG_RETENTION_DAYS: u32 = 7;
pub const SETTING_TRASH_RETENTION_DAYS: &str = "trash_retention_days";
pub const DEFAULT_TRASH_RETENTION_DAYS: u32 = 30;
pub const SETTING_FONT_SIZE: &str = "font_size";
pub const DEFAULT_FONT_SIZE: &str = "medium";
pub const SETTING_LLM_CONFIGS: &str = "llm_configs";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    pub id: String,
    pub timestamp: String,
    pub log_type: String,
    pub level: String,
    pub message: String,
    pub generation_id: Option<String>,
    pub metadata: Option<String>,
    pub response_file: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeLogEntry {
    pub sequence: u64,
    pub timestamp: String,
    pub level: String,
    pub target: String,
    pub message: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LogSearchResult {
    pub logs: Vec<LogEntry>,
    pub total: i32,
    pub page: i32,
    pub page_size: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogSettings {
    pub enabled: bool,
    pub retention_days: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrashSettings {
    pub retention_days: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EndpointSettings {
    pub mode: String,
    pub base_url: String,
    pub generation_url: String,
    pub edit_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ModelProviderProfile {
    pub id: String,
    pub name: String,
    pub api_key: String,
    pub endpoint_settings: EndpointSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ModelProviderProfilesState {
    pub active_provider_id: String,
    pub profiles: Vec<ModelProviderProfile>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImageAdvancedOptions {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub complexity: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frame_count: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frame_duration_ms: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub svg: Option<SvgAuthorOptions>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub markup_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mask_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stream: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub partial_images: Option<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct SvgAuthorOptions {
    pub model: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<SvgReasoningOptions>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct SvgReasoningOptions {
    pub effort: String,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct GenerationProgressContext {
    pub job_id: String,
    pub generation_id: String,
    pub client_request_id: String,
    pub conversation_id: String,
    pub project_id: String,
    pub document_id: Option<String>,
}

#[derive(Debug, Clone)]
pub struct GptImageRequestOptions {
    pub advanced_options: Option<ImageAdvancedOptions>,
    pub(crate) progress_context: Option<GenerationProgressContext>,
    pub(crate) prepared_overlay: Option<crate::api_gateway::PreparedEditImage>,
    pub(crate) aspect_ratio: Option<String>,
    pub(crate) resolution: Option<String>,
    pub size: String,
    pub quality: String,
    pub background: String,
    pub output_format: String,
    pub output_compression: u8,
    pub moderation: String,
    pub input_fidelity: String,
    pub stream: bool,
    pub partial_images: u8,
    pub image_count: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Generation {
    pub id: String,
    pub prompt: String,
    pub engine: String,
    pub request_kind: String,
    pub size: String,
    pub quality: String,
    pub background: String,
    pub output_format: String,
    pub output_compression: i32,
    pub moderation: String,
    pub input_fidelity: String,
    pub image_count: i32,
    pub source_image_count: i32,
    pub source_image_paths: Vec<String>,
    pub request_metadata: Option<String>,
    pub status: String,
    pub error_message: Option<String>,
    pub created_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratedImage {
    pub id: String,
    pub generation_id: String,
    pub file_path: String,
    pub thumbnail_path: String,
    pub width: i32,
    pub height: i32,
    pub file_size: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GenerationResult {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_job_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_job_stage: Option<String>,
    pub generation: Generation,
    pub images: Vec<GeneratedImage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct GenerationSearchFilters {
    pub model: Option<String>,
    pub created_from: Option<String>,
    pub created_to: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SearchResult {
    pub generations: Vec<GenerationResult>,
    pub total: i32,
    pub page: i32,
    pub page_size: i32,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct GenerateResult {
    pub generation_id: String,
    pub conversation_id: String,
    pub images: Vec<GeneratedImage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GenerationJobStatus {
    Queued,
    Running,
    Completed,
    Failed,
    Cancelled,
    Interrupted,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum GenerationJobStage {
    MigrationUnknown,
    Queued,
    Preparing,
    ProviderRequest,
    RetryBackoff,
    ResponseReady,
    LocalProcessing,
    StartupReconciliation,
    LegacyResponseRecovery,
    Terminal,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub struct GenerationJob {
    pub id: String,
    pub client_request_id: String,
    pub generation_id: String,
    pub parent_job_id: Option<String>,
    pub source_kind: String,
    pub source_ref: serde_json::Value,
    pub status: GenerationJobStatus,
    pub stage: GenerationJobStage,
    pub request: serde_json::Value,
    pub provider_kind: String,
    pub provider_profile_id: String,
    pub endpoint_snapshot: String,
    pub chain_attempt: i32,
    pub auto_attempt: i32,
    pub max_auto_attempts: i32,
    pub queued_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub cancel_requested_at: Option<String>,
    pub last_heartbeat_at: Option<String>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
    pub retryable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub struct GenerationJobEvent {
    pub project_id: String,
    pub client_request_id: String,
    pub job_id: String,
    pub generation_id: String,
    pub conversation_id: String,
    pub source_kind: String,
    pub source_ref: serde_json::Value,
    pub status: GenerationJobStatus,
    pub stage: GenerationJobStage,
    pub queue_position: Option<i64>,
    pub chain_attempt: i32,
    pub auto_attempt: i32,
    pub max_auto_attempts: i32,
    pub cancel_requested_at: Option<String>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
    pub retryable: bool,
    pub queued_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub struct EnqueueGenerationResult {
    pub job_id: String,
    pub generation_id: String,
    pub conversation_id: String,
    pub status: GenerationJobStatus,
    pub retryable: bool,
    pub cancel_requested_at: Option<String>,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
    pub queued_at: String,
    pub finished_at: Option<String>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub struct GenerationJobFilter {
    pub project_id: Option<String>,
    pub conversation_id: Option<String>,
    pub document_id: Option<String>,
    pub statuses: Option<Vec<GenerationJobStatus>>,
    pub source_kind: Option<String>,
    pub source_ref_id: Option<String>,
    pub generation_id: Option<String>,
    pub limit: Option<i32>,
    /// Short-lived pagination token. It is invalidated by rowid-changing maintenance such as VACUUM.
    pub cursor: Option<String>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub struct GenerationJobPage {
    pub items: Vec<GenerationJob>,
    /// Short-lived pagination token. It is not a durable job or database identifier.
    pub next_cursor: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct OpenAiImageResponse {
    pub data: Vec<OpenAiImageData>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct OpenAiImageData {
    pub b64_json: Option<String>,
    pub url: Option<String>,
    pub revised_prompt: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conversation {
    pub id: String,
    pub project_id: String,
    pub project_name: Option<String>,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub archived_at: Option<String>,
    pub pinned_at: Option<String>,
    pub deleted_at: Option<String>,
    pub generation_count: i32,
    pub latest_generation_at: Option<String>,
    pub latest_thumbnail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    pub archived_at: Option<String>,
    pub pinned_at: Option<String>,
    pub deleted_at: Option<String>,
    pub conversation_count: i32,
    pub image_count: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanvasDocument {
    #[serde(default)]
    pub revision: i64,
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub document_path: String,
    pub preview_path: Option<String>,
    pub width: i32,
    pub height: i32,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanvasViewport {
    pub x: f64,
    pub y: f64,
    pub scale: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanvasFrame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub aspect: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanvasObject {
    #[serde(default)]
    pub asset_id: Option<String>,
    #[serde(rename = "type")]
    pub object_type: String,
    pub id: String,
    #[serde(default)]
    pub tool: Option<String>,
    #[serde(default)]
    pub points: Vec<f64>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub size: Option<f64>,
    #[serde(default)]
    pub opacity: Option<f64>,
    #[serde(default)]
    pub image_path: Option<String>,
    #[serde(default)]
    pub x: Option<f64>,
    #[serde(default)]
    pub y: Option<f64>,
    #[serde(default)]
    pub width: Option<f64>,
    #[serde(default)]
    pub height: Option<f64>,
    #[serde(default)]
    pub original_width: Option<f64>,
    #[serde(default)]
    pub original_height: Option<f64>,
    #[serde(default)]
    pub rotation: Option<f64>,
    #[serde(default)]
    pub fill: Option<String>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default, rename = "fontSize")]
    pub font_size: Option<f64>,
    #[serde(
        default,
        rename = "fontFamily",
        skip_serializing_if = "Option::is_none"
    )]
    pub font_family: Option<String>,
    #[serde(
        default,
        rename = "fontWeight",
        skip_serializing_if = "Option::is_none"
    )]
    pub font_weight: Option<String>,
    #[serde(default, rename = "fontStyle", skip_serializing_if = "Option::is_none")]
    pub font_style: Option<String>,
    #[serde(default, rename = "textAlign", skip_serializing_if = "Option::is_none")]
    pub text_align: Option<String>,
    #[serde(
        default,
        rename = "letterSpacing",
        skip_serializing_if = "Option::is_none"
    )]
    pub letter_spacing: Option<f64>,
    #[serde(
        default,
        rename = "lineHeight",
        skip_serializing_if = "Option::is_none"
    )]
    pub line_height: Option<f64>,
    #[serde(default, rename = "wrapText", skip_serializing_if = "Option::is_none")]
    pub wrap_text: Option<bool>,
    #[serde(default, rename = "headSize")]
    pub head_size: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanvasLayer {
    pub id: String,
    pub name: String,
    pub visible: bool,
    pub locked: bool,
    pub objects: Vec<CanvasObject>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanvasDocumentContent {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub promo: Option<serde_json::Value>,
    pub version: i32,
    pub viewport: CanvasViewport,
    pub frame: CanvasFrame,
    pub layers: Vec<CanvasLayer>,
    #[serde(default)]
    pub generation_requests: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MissingCanvasAsset {
    pub object_id: String,
    pub asset_id: Option<String>,
    pub image_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanvasDocumentWithContent {
    #[serde(default)]
    pub missing_assets: Vec<MissingCanvasAsset>,
    #[serde(flatten)]
    pub document: CanvasDocument,
    pub content: CanvasDocumentContent,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromptFavorite {
    pub id: String,
    pub prompt: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromptExtraction {
    pub id: String,
    pub image_path: String,
    pub prompt: String,
    pub llm_config_id: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LlmConfig {
    pub id: String,
    pub name: String,
    pub protocol: String,
    pub model: String,
    pub api_key: String,
    pub base_url: String,
    pub capability: String,
    pub enabled: bool,
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn generation_job_status_uses_snake_case_json() {
        for (status, expected) in [
            (GenerationJobStatus::Queued, "queued"),
            (GenerationJobStatus::Running, "running"),
            (GenerationJobStatus::Completed, "completed"),
            (GenerationJobStatus::Failed, "failed"),
            (GenerationJobStatus::Cancelled, "cancelled"),
            (GenerationJobStatus::Interrupted, "interrupted"),
        ] {
            assert_eq!(serde_json::to_value(&status).unwrap(), json!(expected));
            assert_eq!(
                serde_json::from_value::<GenerationJobStatus>(json!(expected)).unwrap(),
                status
            );
        }

        let result = EnqueueGenerationResult {
            job_id: "job-1".to_string(),
            generation_id: "generation-1".to_string(),
            conversation_id: "conversation-1".to_string(),
            status: GenerationJobStatus::Queued,
            retryable: false,
            cancel_requested_at: None,
            error_code: None,
            error_message: None,
            queued_at: "2026-07-10T00:00:00Z".to_string(),
            finished_at: None,
        };
        let value = serde_json::to_value(result).expect("serialize enqueue result");
        assert_eq!(value["status"], json!("queued"));
    }

    #[test]
    fn generation_job_stage_uses_strict_snake_case_json() {
        for (stage, expected) in [
            (GenerationJobStage::MigrationUnknown, "migration_unknown"),
            (GenerationJobStage::Queued, "queued"),
            (GenerationJobStage::Preparing, "preparing"),
            (GenerationJobStage::ProviderRequest, "provider_request"),
            (GenerationJobStage::RetryBackoff, "retry_backoff"),
            (GenerationJobStage::ResponseReady, "response_ready"),
            (GenerationJobStage::LocalProcessing, "local_processing"),
            (
                GenerationJobStage::StartupReconciliation,
                "startup_reconciliation",
            ),
            (
                GenerationJobStage::LegacyResponseRecovery,
                "legacy_response_recovery",
            ),
            (GenerationJobStage::Terminal, "terminal"),
        ] {
            assert_eq!(serde_json::to_value(stage).unwrap(), json!(expected));
            assert_eq!(
                serde_json::from_value::<GenerationJobStage>(json!(expected)).unwrap(),
                stage
            );
        }

        for invalid in [
            "ProviderRequest",
            "providerRequest",
            "provider-request",
            "unknown",
        ] {
            assert!(serde_json::from_value::<GenerationJobStage>(json!(invalid)).is_err());
        }
    }

    #[test]
    fn generation_job_serializes_retryable_as_boolean() {
        let job = GenerationJob {
            id: "job-1".to_string(),
            client_request_id: "request-1".to_string(),
            generation_id: "generation-1".to_string(),
            parent_job_id: None,
            source_kind: "generate".to_string(),
            source_ref: json!({}),
            status: GenerationJobStatus::Failed,
            stage: GenerationJobStage::Terminal,
            request: json!({ "prompt": "a nebula" }),
            provider_kind: "openai".to_string(),
            provider_profile_id: "default".to_string(),
            endpoint_snapshot: "https://api.example.com/v1/images/generations".to_string(),
            chain_attempt: 1,
            auto_attempt: 2,
            max_auto_attempts: 2,
            queued_at: "2026-07-10T00:00:00Z".to_string(),
            started_at: Some("2026-07-10T00:00:01Z".to_string()),
            finished_at: Some("2026-07-10T00:00:02Z".to_string()),
            cancel_requested_at: None,
            last_heartbeat_at: Some("2026-07-10T00:00:01Z".to_string()),
            error_code: Some("provider_unavailable".to_string()),
            error_message: Some("try again later".to_string()),
            retryable: true,
        };

        let value = serde_json::to_value(job).expect("serialize generation job");
        assert_eq!(value["stage"], json!("terminal"));
        assert_eq!(value["retryable"], json!(true));
        assert!(value["retryable"].is_boolean());
    }

    #[test]
    fn generation_job_event_serializes_complete_secret_free_shape() {
        let event = GenerationJobEvent {
            project_id: "project-1".into(),
            client_request_id: "request-1".into(),
            job_id: "job-1".to_string(),
            generation_id: "generation-1".to_string(),
            conversation_id: "conversation-1".to_string(),
            source_kind: "generate".to_string(),
            source_ref: json!({ "id": "source-1" }),
            status: GenerationJobStatus::Running,
            stage: GenerationJobStage::ProviderRequest,
            queue_position: None,
            chain_attempt: 1,
            auto_attempt: 0,
            max_auto_attempts: 2,
            cancel_requested_at: None,
            error_code: None,
            error_message: None,
            retryable: false,
            queued_at: "2026-07-10T00:00:00Z".to_string(),
            started_at: Some("2026-07-10T00:00:01Z".to_string()),
            finished_at: None,
        };

        let value = serde_json::to_value(event).expect("serialize generation job event");
        let keys = value
            .as_object()
            .expect("event object")
            .keys()
            .map(String::as_str)
            .collect::<std::collections::BTreeSet<_>>();
        assert_eq!(
            keys,
            [
                "auto_attempt",
                "cancel_requested_at",
                "chain_attempt",
                "client_request_id",
                "project_id",
                "conversation_id",
                "error_code",
                "error_message",
                "finished_at",
                "generation_id",
                "job_id",
                "max_auto_attempts",
                "queue_position",
                "queued_at",
                "retryable",
                "source_kind",
                "source_ref",
                "stage",
                "started_at",
                "status",
            ]
            .into_iter()
            .collect()
        );
        assert_eq!(value["stage"], json!("provider_request"));
        let encoded = serde_json::to_string(&value).expect("encode event JSON");
        for secret in [
            "api_key",
            "request_json",
            "endpoint_snapshot",
            "provider_profile_id",
            "secret-key",
        ] {
            assert!(!encoded.contains(secret), "event leaked {secret}");
        }
    }
}
