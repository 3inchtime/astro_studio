use crate::canvas::{
    documents, exports,
    generation::{self, CanvasGenerationStatus},
};
use crate::db::Database;
use crate::error::AppError;
use crate::models::{CanvasDocument, CanvasDocumentContent, CanvasDocumentWithContent};
use crate::source_images::SelectedImageRegistry;
use std::path::{Path, PathBuf};
use tauri::{Manager, State};

fn asset_root(app: &tauri::AppHandle) -> Result<PathBuf, AppError> {
    crate::storage::asset_root(app).map_err(|e| AppError::FileSystem {
        message: e.to_string(),
    })
}

#[tauri::command]
pub(crate) fn create_canvas_document(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    project_id: Option<String>,
    name: Option<String>,
    modeling: Option<bool>,
) -> Result<CanvasDocument, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    let create = if modeling.unwrap_or(false) {
        documents::create_model
    } else {
        documents::create
    };
    create(
        &db,
        &asset_root(&app)?,
        project_id.as_deref(),
        name.as_deref(),
    )
}

#[tauri::command]
pub(crate) fn duplicate_design_document(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    source_id: String,
    name: String,
    expected_revision: i64,
) -> Result<CanvasDocument, AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    documents::duplicate_design(
        &db,
        &asset_root(&app)?,
        &source_id,
        &name,
        expected_revision,
    )
}

#[tauri::command]
pub(crate) fn list_canvas_documents(
    db: State<'_, Database>,
    project_id: Option<String>,
    modeling_only: Option<bool>,
) -> Result<Vec<CanvasDocument>, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    if modeling_only.unwrap_or(false) {
        return documents::list_models(&db, project_id.as_deref());
    }
    documents::list(&db, project_id.as_deref())
}

#[tauri::command]
pub(crate) fn get_canvas_document(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    id: String,
) -> Result<CanvasDocumentWithContent, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    documents::load(&db, &asset_root(&app)?, &id)
}

#[tauri::command]
pub(crate) fn save_canvas_document(
    app: tauri::AppHandle,
    selected_images: State<'_, SelectedImageRegistry>,
    db: State<'_, Database>,
    id: String,
    content: CanvasDocumentContent,
    preview_png_base64: Option<String>,
    expected_revision: i64,
) -> Result<CanvasDocument, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    documents::save(
        &db,
        &asset_root(&app)?,
        &id,
        content,
        preview_png_base64.as_deref(),
        expected_revision,
        &|path| selected_images.contains_path(path),
    )
}

#[tauri::command]
pub(crate) fn import_canvas_asset(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    selected_images: State<'_, SelectedImageRegistry>,
    path: String,
) -> Result<crate::canvas_assets::CanvasAsset, AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    if !selected_images.contains_path(Path::new(&path))? {
        return Err(AppError::Validation {
            message: "Image file was not selected from Astro Studio".into(),
        });
    }
    let root = asset_root(&app)?;
    let asset = crate::canvas_assets::import_asset(&db, &root, Path::new(&path))?;
    selected_images.register_paths(&[PathBuf::from(&asset.file_path)])?;
    Ok(asset)
}

#[tauri::command]
pub(crate) fn rename_canvas_document(
    db: State<'_, Database>,
    id: String,
    name: String,
) -> Result<CanvasDocument, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    documents::rename(&db, &id, &name)
}

#[tauri::command]
pub(crate) fn delete_canvas_document<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    db: State<'_, Database>,
    id: String,
) -> Result<(), AppError> {
    crate::generation_execution::delete_with_jobs(
        &app,
        db.inner(),
        crate::generation_execution::DeletionScope::CanvasDocument(&id),
        |tx| documents::delete(tx, &id),
    )
}

#[tauri::command]
pub(crate) fn save_canvas_export(
    app: tauri::AppHandle,
    document_id: String,
    png_base64: String,
) -> Result<String, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    exports::save(
        &asset_root(&app)?,
        &document_id,
        &png_base64,
        app.state::<SelectedImageRegistry>().inner(),
    )
}

#[tauri::command]
pub(crate) fn get_canvas_generation_status(
    db: State<'_, Database>,
    document_id: String,
    request_id: String,
) -> Result<Option<CanvasGenerationStatus>, AppError> {
    let _library_operation = crate::storage::write_operation::<AppError>()?;
    generation::read_canvas_generation_status(&*db.connection()?, &document_id, &request_id)
}

// Only a path from the current window's latest single-file OS drop can
// bypass the picker. The webview never supplies the path used for I/O.
#[derive(Default)]
pub(crate) struct ModelDrop(std::sync::Mutex<Option<(String, PathBuf)>>);

impl ModelDrop {
    pub(crate) fn record(&self, label: &str, paths: &[PathBuf]) {
        if let Ok(mut pending) = self.0.lock() {
            *pending = match paths {
                [path]
                    if path.extension().is_some_and(|ext| {
                        ext.eq_ignore_ascii_case("glb") || ext.eq_ignore_ascii_case("json")
                    }) =>
                {
                    Some((label.to_owned(), path.clone()))
                }
                _ => None,
            };
        }
    }

    fn take(&self, label: &str, path: &Path) -> Result<PathBuf, AppError> {
        self.0
            .lock()
            .ok()
            .and_then(|mut pending| pending.take())
            .filter(|(window, file)| window == label && file == path)
            .map(|(_, file)| file)
            .ok_or_else(|| AppError::Validation {
                message: "modelTransferError".into(),
            })
    }
}

#[tauri::command]
pub(crate) async fn pick_promo_model(
    app: tauri::AppHandle,
    window: tauri::Window,
    dropped_path: Option<PathBuf>,
) -> Result<Option<crate::canvas::model_assets::ImportedModel>, AppError> {
    let source = if let Some(path) = dropped_path {
        app.state::<ModelDrop>().take(window.label(), &path)?
    } else if let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("3D models", &["glb", "json"])
        .pick_file()
        .await
    {
        file.path().to_path_buf()
    } else {
        return Ok(None);
    };
    tokio::task::spawn_blocking(move || {
        let _operation = crate::storage::write_operation::<AppError>()?;
        if !app
            .asset_protocol_scope()
            .is_allowed(source.canonicalize()?)
        {
            return Err(AppError::Validation {
                message: "modelTransferError".into(),
            });
        }
        crate::canvas::model_assets::import(
            app.state::<Database>().inner(),
            &asset_root(&app)?,
            &source,
        )
        .map(Some)
    })
    .await
    .map_err(|_| AppError::FileSystem {
        message: "The model import worker stopped".into(),
    })?
}

#[tauri::command]
pub(crate) async fn import_dropped_model(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<crate::canvas::model_assets::ImportedModel, AppError> {
    let (tauri::ipc::InvokeBody::Raw(bytes), Some(format)) = (
        request.body(),
        request
            .headers()
            .get("x-model-format")
            .and_then(|h| h.to_str().ok()),
    ) else {
        return Err(AppError::Validation {
            message: "invalidScene".into(),
        });
    };
    let name = match format {
        "json" => "model.json",
        "glb" => "model.glb",
        _ => {
            return Err(AppError::Validation {
                message: "invalidScene".into(),
            })
        }
    };
    let _operation = crate::storage::write_operation::<AppError>()?;
    crate::canvas::model_assets::import_bytes(
        app.state::<Database>().inner(),
        &asset_root(&app)?,
        name.into(),
        bytes,
    )
}

#[tauri::command]
pub(crate) fn resolve_promo_model(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    id: String,
) -> Result<crate::storage::assets::ImageAsset, AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    crate::canvas::model_assets::resolve(&db, &asset_root(&app)?, id)
}

async fn poster_destination(suggested_name: &str, extension: &str) -> Option<std::path::PathBuf> {
    let stem: String = suggested_name
        .strip_suffix(&format!(".{extension}"))
        .unwrap_or(suggested_name)
        .chars()
        .take(140)
        .map(|c| {
            if c.is_control() || "/\\:*?\"<>|".contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect();
    let stem = stem.trim_matches(&['.', ' '][..]);
    let name = format!(
        "{}.{extension}",
        if stem.is_empty() { "poster" } else { stem }
    );
    rfd::AsyncFileDialog::new()
        .add_filter(extension.to_uppercase(), &[extension])
        .set_file_name(name)
        .save_file()
        .await
        .map(|f| f.path().to_owned())
}

#[tauri::command]
pub(crate) async fn export_promo_series(
    entries: Vec<exports::PosterExportEntry>,
    suggested_name: String,
) -> Result<bool, AppError> {
    let Some(destination) = poster_destination(&suggested_name, "zip").await else {
        return Ok(false);
    };
    tokio::task::spawn_blocking(move || exports::write_poster_series(&destination, &entries))
        .await
        .map_err(|e| AppError::FileSystem {
            message: e.to_string(),
        })??;
    Ok(true)
}

#[tauri::command]
pub(crate) async fn export_promo_png(
    png_base64: String,
    suggested_name: String,
) -> Result<bool, AppError> {
    let destination = poster_destination(&suggested_name, "png").await;
    tokio::task::spawn_blocking(move || {
        exports::write_poster_export(destination.as_deref(), &png_base64)
    })
    .await
    .map_err(|e| AppError::FileSystem {
        message: e.to_string(),
    })?
}

#[tauri::command]
pub(crate) fn save_promo_image(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    document_id: String,
    png_base64: String,
) -> Result<crate::canvas_assets::CanvasAsset, AppError> {
    let _operation = crate::storage::write_operation::<AppError>()?;
    documents::read_canvas_document(&*db.connection()?, &document_id)?;
    crate::canvas_assets::save_poster_png(&db, &asset_root(&app)?, &png_base64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_last_single_native_model_drop_can_be_claimed_once_by_its_window() {
        let drop = ModelDrop::default();
        let file = PathBuf::from("A.GLB");
        let other = PathBuf::from("Scene.json");
        let record = || drop.record("main", std::slice::from_ref(&file));
        assert!(drop.take("main", &file).is_err());
        record();
        assert!(drop.take("other", &file).is_err());
        record();
        assert!(drop.take("main", &other).is_err());
        record();
        drop.record("main", &[file.clone(), other.clone()]);
        assert!(drop.take("main", &file).is_err());
        drop.record("main", &[PathBuf::from("private.txt")]);
        assert!(drop.take("main", Path::new("private.txt")).is_err());
        drop.record("main", std::slice::from_ref(&other));
        assert_eq!(drop.take("main", &other).unwrap(), other);
        assert!(drop.take("main", &other).is_err());
    }
}
