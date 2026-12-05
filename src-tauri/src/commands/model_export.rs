use crate::error::AppError;
use std::path::Path;
use tauri::ipc::{InvokeBody, Request};

/// Binary IPC carries no caller-controlled destination path.
#[tauri::command]
pub(crate) async fn export_reviewed_model(request: Request<'_>) -> Result<bool, AppError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(AppError::Validation {
            message: "Expected binary GLB data".into(),
        });
    };
    let destination = rfd::AsyncFileDialog::new()
        .add_filter("GLB", &["glb"])
        .set_file_name("model.glb")
        .save_file()
        .await;
    write_selected(destination.as_ref().map(|file| file.path()), bytes)
}

fn write_selected(destination: Option<&Path>, bytes: &[u8]) -> Result<bool, AppError> {
    let Some(path) = destination else {
        return Ok(false);
    };
    if !path
        .extension()
        .is_some_and(|value| value.eq_ignore_ascii_case("glb"))
    {
        return Err(AppError::Validation {
            message: "Choose a .glb filename".into(),
        });
    }
    crate::canvas::model_assets::validate(bytes)?;
    crate::storage::atomic_write(path, bytes)
        .map_err(|message| AppError::FileSystem { message })?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancellation_and_invalid_payload_leave_existing_destinations_untouched() {
        let dir = crate::storage::temporary(&std::env::temp_dir(), "model-export").unwrap();
        let file = dir.0.join("delivery.glb");
        std::fs::write(&file, b"old").unwrap();
        assert!(!write_selected(None, b"invalid").unwrap());
        assert!(write_selected(Some(&file), b"invalid").is_err());
        assert_eq!(std::fs::read(&file).unwrap(), b"old");
        assert_eq!(std::fs::read_dir(&dir.0).unwrap().count(), 1);
    }

    #[test]
    fn replaces_only_the_selected_glb_with_a_complete_importable_file() {
        let dir = crate::storage::temporary(&std::env::temp_dir(), "model-export").unwrap();
        let file = dir.0.join("delivery.GLB");
        let mut json = br#"{"asset":{"version":"2.0"},"scenes":[{}],"scene":0}"#.to_vec();
        while !json.len().is_multiple_of(4) {
            json.push(b' ');
        }
        let mut bytes = b"glTF".to_vec();
        bytes.extend_from_slice(&2u32.to_le_bytes());
        bytes.extend_from_slice(&((20 + json.len()) as u32).to_le_bytes());
        bytes.extend_from_slice(&(json.len() as u32).to_le_bytes());
        bytes.extend_from_slice(b"JSON");
        bytes.extend_from_slice(&json);
        std::fs::write(&file, b"previous").unwrap();
        assert!(write_selected(Some(&file), &bytes).unwrap());
        assert_eq!(std::fs::read(&file).unwrap(), bytes);
        assert!(write_selected(Some(&dir.0.join("wrong.txt")), &bytes).is_err());
        assert_eq!(std::fs::read_dir(&dir.0).unwrap().count(), 1);
    }
}
