use crate::{
    credentials::{LlmConfigDto, LlmConfigWrite},
    db::Database,
    error::AppError,
    llm::{config, design, prompts},
    models::PromptExtraction,
};
use tauri::State;

#[tauri::command(async)]
pub(crate) fn reveal_llm_api_key(
    db: State<'_, Database>,
    config_id: String,
) -> Result<String, AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    config::read_llm_configs(&db)?
        .into_iter()
        .find(|c| c.id == config_id)
        .map(|c| c.api_key)
        .ok_or(AppError::CredentialUnavailable)
}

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
pub(crate) fn relink_history_image(
    db: State<'_, Database>,
    owner: String,
    record_id: String,
    index: Option<usize>,
    old_path: String,
    new_path: String,
) -> Result<(), AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    prompts::relink_history_image(&db, &owner, &record_id, index, &old_path, &new_path)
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
#[allow(clippy::too_many_arguments)]
pub(crate) async fn propose_promo(
    webview: tauri::Webview,
    db: State<'_, Database>,
    selected_images: State<'_, crate::source_images::SelectedImageRegistry>,
    kind: crate::llm::promo::Kind,
    instruction: String,
    context: serde_json::Value,
    image_paths: Option<Vec<String>>,
    output: Option<tauri::ipc::JavaScriptChannelId>,
    render_pngs: Option<Vec<String>>,
    modeling_service_id: Option<String>,
) -> Result<serde_json::Value, AppError> {
    use tauri::Manager;
    let output = output.map(|id| id.channel_on::<_, String>(webview.clone()));
    let paths = image_paths.unwrap_or_default();
    let render_pngs = render_pngs.unwrap_or_default();
    let image_count = paths.len() + render_pngs.len();
    crate::llm::promo::validate_input(
        &instruction,
        &context,
        &kind,
        paths.len(),
        render_pngs.len(),
    )?;
    let (config, mut images, effort) = {
        let _operation = crate::storage::write_operation::<AppError>()?;
        let role = design::Role::for_proposal(&kind);
        let pinned = if matches!(kind, crate::llm::promo::Kind::Model) {
            modeling_service_id.as_deref()
        } else {
            None
        };
        let config =
            role.request_config(&db, kind.needs_vision(&context, image_count > 0), pinned)?;
        let images = crate::llm::images::load_registered_images(
            webview.app_handle(),
            &db,
            &selected_images,
            &paths,
        )?;
        let effort = if matches!(kind, crate::llm::promo::Kind::Model) {
            crate::llm::effort::for_config(&db, &config)?
        } else {
            Default::default()
        };
        (config, images, effort)
    };
    // A refinement candidate may be rejected. Keep its temporary pixels out of the asset library.
    for png in render_pngs {
        images.push(crate::llm::ImageData {
            data: crate::canvas_assets::decode_poster_png(&png)?,
            media_type: "image/png".into(),
        });
    }
    let mut client = crate::llm::create_client_with_timeout(
        &config,
        kind.timeout_secs(&context, !images.is_empty()),
    )?;
    client.set_effort(effort);
    let emit = |text: &str| {
        if let Some(channel) = &output {
            let _ = channel.send(text.to_owned());
        }
    };
    let callback = output
        .as_ref()
        .map(|_| &emit as crate::llm::stream::Output<'_>);
    let pin_model =
        matches!(kind, crate::llm::promo::Kind::Model) && context["task"] == "program_assess";
    let mut proposal = crate::llm::promo::propose(
        client.as_ref(),
        kind,
        &instruction,
        &context,
        &images,
        callback,
    )
    .await?;
    if pin_model {
        proposal["modelingServiceId"] = config.id.into();
    }
    Ok(proposal)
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

#[tauri::command]
pub(crate) fn modeling_effort_preference(
    db: State<'_, Database>,
    config_id: String,
    model: String,
    change: Option<crate::llm::effort::Effort>,
) -> Result<crate::llm::effort::Effort, AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    crate::llm::effort::preference(&db, &config_id, &model, change)
}
