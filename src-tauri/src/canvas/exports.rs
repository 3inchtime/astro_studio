use super::{decode_base64_bytes, ensure_canvas_dirs};
use crate::{error::AppError, source_images::SelectedImageRegistry};
use std::{fs, path::Path};

fn validate_canvas_document_id_component(document_id: &str) -> Result<String, AppError> {
    let document_id = document_id.trim();
    if uuid::Uuid::parse_str(document_id).is_err() {
        return Err(AppError::Validation {
            message: "Invalid canvas document id.".to_string(),
        });
    }
    Ok(document_id.to_string())
}

pub(crate) fn save(
    root: &Path,
    document_id: &str,
    png_base64: &str,
    registry: &SelectedImageRegistry,
) -> Result<String, AppError> {
    let exports_dir = ensure_canvas_dirs(root)?.exports;
    let exports_dir = exports_dir
        .canonicalize()
        .map_err(|e| AppError::FileSystem {
            message: format!("Resolve canvas exports dir failed: {}", e),
        })?;
    let document_id = validate_canvas_document_id_component(document_id)?;
    let document_dir = exports_dir.join(&document_id);
    if !document_dir.starts_with(&exports_dir) {
        return Err(AppError::Validation {
            message: "Canvas export path is outside managed storage.".to_string(),
        });
    }
    fs::create_dir_all(&document_dir).map_err(|e| AppError::FileSystem {
        message: format!("Create canvas export dir failed: {}", e),
    })?;

    let bytes = decode_base64_bytes(png_base64)?;
    let file_path = document_dir.join(format!("{}-frame.png", uuid::Uuid::new_v4()));
    write_registered_canvas_export(&file_path, &bytes, registry)
}

pub(crate) fn write_poster_export(destination: Option<&Path>, png: &str) -> Result<bool, AppError> {
    let Some(path) = destination else {
        return Ok(false);
    };
    let bytes = crate::canvas_assets::decode_poster_png(png)?;
    crate::storage::atomic_write(path, &bytes)
        .map_err(|message| AppError::FileSystem { message })?;
    Ok(true)
}

#[derive(serde::Deserialize)]
pub(crate) struct PosterExportEntry {
    name: String,
    png: String,
}

pub(crate) fn write_poster_series(
    destination: &Path,
    entries: &[PosterExportEntry],
) -> Result<(), AppError> {
    use std::{
        collections::HashSet,
        io::{Cursor, Write},
    };
    let invalid = || AppError::Validation {
        message: "Invalid poster PNG series.".into(),
    };
    let mut names = HashSet::new();
    let mut size = 0usize;
    if entries.is_empty() {
        return Err(invalid());
    }
    let mut archive = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let options =
        zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for entry in entries {
        if entry.name.len() > 240
            || !entry.name.ends_with(".png")
            || entry.name.starts_with('.')
            || entry
                .name
                .chars()
                .any(|c| c.is_control() || "/\\:*?\"<>|".contains(c))
            || !names.insert(entry.name.to_lowercase())
        {
            return Err(invalid());
        }
        let png = crate::canvas_assets::decode_poster_png(&entry.png)?;
        size = size.checked_add(png.len()).ok_or_else(invalid)?;
        if size > 128 * 1024 * 1024 {
            return Err(invalid());
        }
        archive
            .start_file(&entry.name, options)
            .map_err(|e| AppError::FileSystem {
                message: e.to_string(),
            })?;
        archive.write_all(&png)?;
    }
    let bytes = archive
        .finish()
        .map_err(|e| AppError::FileSystem {
            message: e.to_string(),
        })?
        .into_inner();
    crate::storage::atomic_write(destination, &bytes)
        .map_err(|message| AppError::FileSystem { message })
}

fn write_registered_canvas_export(
    file_path: &Path,
    bytes: &[u8],
    registry: &SelectedImageRegistry,
) -> Result<String, AppError> {
    fs::write(file_path, bytes).map_err(|error| AppError::FileSystem {
        message: format!("Write canvas export failed: {error}"),
    })?;
    // Generated canvas inputs enter the same explicit selection registry as
    // picker imports. Keep the generic image-edit file boundary unchanged.
    registry
        .register_paths(&[file_path.to_path_buf()])?
        .into_iter()
        .next()
        .ok_or_else(|| AppError::Validation {
            message: "Canvas export registration failed.".to_string(),
        })
}

#[cfg(test)]
mod tests;
