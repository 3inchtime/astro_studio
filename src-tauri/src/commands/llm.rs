use crate::{
    credentials::{LlmConfigDto, LlmConfigWrite},
    db::Database,
    error::AppError,
    llm::{config, design, prompts},
    models::PromptExtraction,
};
use tauri::State;

// Reading the native vault can wait for an OS prompt while the editor is open.
#[tauri::command(async)]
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
        let config = design::Role::for_proposal(&kind).request_config(&db, !paths.is_empty())?;
        let images =
            crate::llm::images::load_registered_images(&app, &db, &selected_images, &paths)?;
        (config, images)
    };
    let client =
        crate::llm::create_client_with_timeout(&config, kind.timeout_secs(!images.is_empty()))?;
    crate::llm::promo::propose(client.as_ref(), kind, &instruction, &context, &images).await
}

#[tauri::command]
pub(crate) fn get_design_llm_selection(
    db: State<'_, Database>,
    role: design::Role,
) -> Result<Option<String>, AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    role.selection(&db)
}

#[tauri::command]
pub(crate) fn set_design_llm_selection(
    db: State<'_, Database>,
    role: design::Role,
    config_id: Option<String>,
) -> Result<(), AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    role.save(&db, config_id.as_deref())
}

#[tauri::command]
pub(crate) async fn list_available_llm_models(
    db: State<'_, Database>,
    request: crate::llm::discovery::DiscoveryRequest,
) -> Result<Vec<crate::llm::discovery::AvailableModel>, AppError> {
    let (url, anthropic, key) = {
        let _operation = crate::storage::write_operation::<AppError>()?;
        request.prepare(&db)?
    };
    crate::llm::discovery::fetch(url, anthropic, key).await
}
