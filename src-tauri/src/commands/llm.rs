use crate::{
    credentials::{LlmConfigDto, LlmConfigWrite},
    db::Database,
    error::AppError,
    llm::{config, prompts},
    models::PromptExtraction,
};
use tauri::State;

#[tauri::command]
pub(crate) fn get_llm_configs(db: State<'_, Database>) -> Result<Vec<LlmConfigDto>, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    config::get_llm_configs(db.inner())
}

#[tauri::command]
pub(crate) fn save_llm_configs(
    db: State<'_, Database>,
    configs: Vec<LlmConfigWrite>,
) -> Result<(), AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    config::save_llm_configs(db.inner(), configs)
}

#[tauri::command]
pub(crate) fn get_prompt_extractions(
    db: State<'_, Database>,
    limit: Option<u32>,
) -> Result<Vec<PromptExtraction>, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    prompts::get_prompt_extractions(db.inner(), limit)
}

#[tauri::command]
pub(crate) async fn optimize_prompt(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    selected_images: State<'_, crate::source_images::SelectedImageRegistry>,
    prompt: String,
    config_id: String,
    image_paths: Option<Vec<String>>,
) -> Result<String, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    prompts::optimize_prompt(
        &app,
        db.inner(),
        selected_images.inner(),
        prompt,
        config_id,
        image_paths,
    )
    .await
}

#[tauri::command]
pub(crate) async fn extract_prompt_from_image(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    selected_images: State<'_, crate::source_images::SelectedImageRegistry>,
    image_path: String,
    config_id: String,
    language: String,
) -> Result<PromptExtraction, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    prompts::extract_prompt_from_image(
        &app,
        db.inner(),
        selected_images.inner(),
        image_path,
        config_id,
        language,
    )
    .await
}

#[tauri::command]
pub(crate) async fn propose_promo(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    selected_images: State<'_, crate::source_images::SelectedImageRegistry>,
    kind: crate::llm::promo::Kind,
    instruction: String,
    context: serde_json::Value,
    image_paths: Option<Vec<String>>,
) -> Result<serde_json::Value, AppError> {
    let paths = image_paths.unwrap_or_default();
    crate::llm::promo::validate_input(&instruction, &context, &paths)?;
    let (config, images) = {
        let _operation = crate::storage::write_operation::<AppError>()?;
        let configs = config::read_llm_configs(&db)?;
        let config = if paths.is_empty() {
            configs
                .iter()
                .filter(|c| c.enabled)
                .find(|c| c.capability == "text")
                .or_else(|| {
                    configs
                        .iter()
                        .find(|c| c.enabled && c.capability == "multimodal")
                })
                .ok_or_else(|| AppError::Validation {
                    message:
                        "Enable a text or multimodal LLM in Settings to request a poster proposal"
                            .into(),
                })?
        } else {
            config::resolve_multimodal_config(&configs, "")?
        };
        let images =
            crate::llm::images::load_registered_images(&app, &db, &selected_images, &paths)?;
        (config.clone(), images)
    };
    let client = crate::llm::images::create_multimodal_llm_client(&config)?;
    crate::llm::promo::propose(client.as_ref(), kind, &instruction, &context, &images).await
}
