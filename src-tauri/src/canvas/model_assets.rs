//! Imported model files have their own managed storage.
use super::promo::invalid;
use crate::{
    canvas_assets::write_new_file, db::Database, error::AppError, storage::assets::ImageAsset,
};
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs,
    io::{Cursor, Read},
    path::Path,
    sync::LazyLock,
};

const MIB: usize = 1024 * 1024;
#[derive(Deserialize)]
struct ImportLimits {
    file_mib: usize,
    glb_metadata_mib: usize,
    texture_count: usize,
    texture_side: u32,
    texture_pixels: u64,
}
static LIMITS: LazyLock<ImportLimits> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../shared/model-import-limits.json"))
        .expect("invalid bundled model import limits")
});

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PortableModel {
    version: u8,
    unit: String,
    grounded: bool,
    studio_environment: bool,
}

fn scene_metadata(doc: &Value) -> Option<PortableModel> {
    let index = doc.get("scene").map_or(Some(0), Value::as_u64)?;
    let info = &doc["scenes"][usize::try_from(index).ok()?]["extras"]["astroStudioModel"];
    PortableModel::deserialize(info)
        .ok()
        .filter(|v| v.version == 1 && matches!(v.unit.as_str(), "relative" | "mm"))
}

fn number(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at + 4)?.try_into().ok()?))
}
fn array<'a>(value: &'a Value, name: &str) -> Result<&'a [Value], AppError> {
    match value.get(name) {
        None => Ok(&[]),
        Some(Value::Array(items)) => Ok(items),
        _ => Err(invalid(format!("Invalid GLB {name}"))),
    }
}
fn integer(value: &Value, key: &str) -> Result<usize, AppError> {
    value[key]
        .as_u64()
        .and_then(|v| usize::try_from(v).ok())
        .ok_or_else(|| invalid(format!("Invalid GLB {key}")))
}
pub(crate) fn validate(bytes: &[u8]) -> Result<Option<PortableModel>, AppError> {
    if bytes.len() > LIMITS.file_mib * MIB {
        return Err(invalid("modelTooLarge"));
    }
    if bytes.get(..4) != Some(b"glTF")
        || number(bytes, 4) != Some(2)
        || number(bytes, 8) != Some(bytes.len() as u32)
    {
        return Err(invalid("Expected a GLB 2.0 file"));
    }
    let mut pos = 12;
    let mut json = None;
    let mut binary = None;
    while pos < bytes.len() {
        let len = number(bytes, pos).ok_or_else(|| invalid("Truncated GLB chunk"))? as usize;
        let tag = number(bytes, pos + 4);
        pos += 8;
        let end = pos
            .checked_add(len)
            .ok_or_else(|| invalid("Invalid GLB chunk"))?;
        let chunk = bytes
            .get(pos..end)
            .filter(|_| len.is_multiple_of(4))
            .ok_or_else(|| invalid("GLB chunk exceeds its declared length"))?;
        match tag {
            Some(0x4e4f534a)
                if json.is_none() && pos == 20 && len <= LIMITS.glb_metadata_mib * MIB =>
            {
                json = Some(
                    serde_json::from_slice::<Value>(chunk)
                        .map_err(|_| invalid("Invalid GLB scene JSON"))?,
                )
            }
            Some(0x004e4942) if json.is_some() && binary.is_none() => binary = Some(chunk),
            _ => return Err(invalid("Unsupported GLB chunk layout")),
        }
        pos = end;
    }
    let doc = json.ok_or_else(|| invalid("Missing GLB JSON chunk"))?;
    if doc["asset"]["version"].as_str() != Some("2.0") {
        return Err(invalid("Unsupported glTF version"));
    }
    let buffers = array(&doc, "buffers")?;
    let bin = binary.unwrap_or_default();
    if buffers.len() > 1 || buffers.iter().any(|buffer| buffer.get("uri").is_some()) {
        return Err(invalid(
            "Pack geometry and textures into the GLB before importing",
        ));
    }
    let logical_size = buffers
        .first()
        .map(|b| integer(b, "byteLength"))
        .transpose()?
        .unwrap_or(0);
    if logical_size > bin.len() || bin.len() - logical_size > 3 {
        return Err(invalid("Invalid embedded buffer size"));
    }
    let views = array(&doc, "bufferViews")?;
    let mut ranges = Vec::with_capacity(views.len());
    for view in views {
        let offset = match view.get("byteOffset") {
            None => 0,
            Some(_) => integer(view, "byteOffset")?,
        };
        let end = offset
            .checked_add(integer(view, "byteLength")?)
            .filter(|e| *e <= logical_size)
            .ok_or_else(|| invalid("GLB buffer view exceeds the embedded buffer"))?;
        if integer(view, "buffer")? != 0 || buffers.is_empty() {
            return Err(invalid("GLB buffer view references missing data"));
        }
        ranges.push(offset..end);
    }
    let images = array(&doc, "images")?;
    if images.len() > LIMITS.texture_count {
        return Err(invalid("GLB exceeds the embedded texture limit"));
    }
    let mut pixels = 0;
    for image in images {
        if image.get("uri").is_some() {
            return Err(invalid(
                "Embed textures as GLB buffer views before importing",
            ));
        }
        let range = ranges
            .get(integer(image, "bufferView")?)
            .ok_or_else(|| invalid("Missing GLB texture buffer view"))?;
        let format = match image["mimeType"].as_str() {
            Some("image/png") => image::ImageFormat::Png,
            Some("image/jpeg") => image::ImageFormat::Jpeg,
            Some("image/webp") => image::ImageFormat::WebP,
            _ => return Err(invalid("Use embedded PNG, JPEG or WebP textures")),
        };
        let (w, h) = image::ImageReader::with_format(Cursor::new(&bin[range.clone()]), format)
            .into_dimensions()
            .map_err(|_| invalid("Invalid GLB texture"))?;
        if w == 0 || h == 0 || w > LIMITS.texture_side || h > LIMITS.texture_side {
            return Err(invalid("GLB texture dimensions out of bounds"));
        }
        pixels += u64::from(w) * u64::from(h);
        if pixels > LIMITS.texture_pixels {
            return Err(invalid("GLB texture pixel budget exceeded"));
        }
    }
    Ok(scene_metadata(&doc))
}

// Skip geometry arrays when validating Three.js JSON. Materializing every
// vertex as a serde_json::Value costs several times the size of the file.
#[derive(Deserialize)]
struct ThreeScene {
    metadata: ThreeType,
    object: ThreeType,
    #[serde(default)]
    images: Vec<Value>,
}

#[derive(Deserialize)]
struct ThreeType {
    r#type: String,
}

fn embedded_scene_image(value: &Value) -> bool {
    match value {
        Value::String(url) => [
            "data:image/png;base64,",
            "data:image/jpeg;base64,",
            "data:image/webp;base64,",
        ]
        .iter()
        .any(|prefix| {
            url.get(..prefix.len())
                .is_some_and(|s| s.eq_ignore_ascii_case(prefix))
        }),
        Value::Array(faces) => faces.iter().all(embedded_scene_image),
        Value::Object(image) => image.get("data").is_some_and(Value::is_array),
        _ => false,
    }
}

#[derive(Serialize)]
pub(crate) struct ImportedModel {
    pub id: String,
    pub file_path: String,
    pub original_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub portable: Option<PortableModel>,
}

pub(crate) fn import(db: &Database, root: &Path, source: &Path) -> Result<ImportedModel, AppError> {
    let original_name = source
        .file_name()
        .ok_or_else(|| invalid("Missing model filename"))?
        .to_string_lossy()
        .into_owned();
    let file = fs::File::open(source)?;
    let meta = file.metadata()?;
    if !meta.is_file() {
        return Err(invalid("fileRequirements"));
    }
    let limit = (LIMITS.file_mib * MIB) as u64;
    if meta.len() > limit {
        return Err(invalid("modelTooLarge"));
    }
    let mut data = Vec::with_capacity(meta.len() as usize + 1);
    file.take(limit + 1).read_to_end(&mut data)?;
    import_bytes(db, root, original_name, &data)
}

pub(crate) fn import_bytes(
    db: &Database,
    root: &Path,
    original_name: String,
    data: &[u8],
) -> Result<ImportedModel, AppError> {
    if data.len() > LIMITS.file_mib * MIB {
        return Err(invalid("modelTooLarge"));
    }
    let ext = Path::new(&original_name).extension().unwrap_or_default();
    let (extension, portable) = if ext.eq_ignore_ascii_case("json") {
        let scene: ThreeScene =
            serde_json::from_slice(data).map_err(|_| invalid("invalidScene"))?;
        if !scene.metadata.r#type.eq_ignore_ascii_case("object") || scene.object.r#type.is_empty() {
            return Err(invalid("invalidScene"));
        }
        if !scene
            .images
            .iter()
            .all(|image| embedded_scene_image(&image["url"]))
        {
            return Err(invalid("externalAsset"));
        }
        ("json", None)
    } else if ext.eq_ignore_ascii_case("glb") {
        let portable = validate(data).map_err(|error| match error {
            AppError::Validation { message }
                if message.starts_with("Embed textures")
                    || message.starts_with("Pack geometry") =>
            {
                invalid("externalAsset")
            }
            _ => invalid("invalidGlb"),
        })?;
        ("glb", portable)
    } else {
        return Err(invalid("fileRequirements"));
    };
    let dir = root.join("canvas/models");
    fs::create_dir_all(&dir)?;
    let canonical = dir.canonicalize()?;
    if !canonical.starts_with(root.canonicalize()?) {
        return Err(invalid("Model storage escapes library"));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let path = canonical.join(format!("{id}.{extension}"));
    let file_path = path.to_string_lossy().into_owned();
    write_new_file(&path, data)?;
    let insert = (|| -> Result<(), AppError> {
        db.connection()?.execute(
            "INSERT INTO promo_model_assets(id,file_path) VALUES(?1,?2)",
            [&id, &file_path],
        )?;
        Ok(())
    })();
    if let Err(e) = insert {
        let _ = fs::remove_file(&path);
        return Err(e);
    }
    Ok(ImportedModel {
        id,
        file_path,
        original_name,
        portable,
    })
}

pub(crate) fn resolve(db: &Database, root: &Path, id: String) -> Result<ImageAsset, AppError> {
    let path: String = db
        .connection()?
        .query_row(
            "SELECT file_path FROM promo_model_assets WHERE id=?1",
            [&id],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| invalid("Model is not registered"))?;
    let canonical = Path::new(&path)
        .canonicalize()
        .map_err(|_| invalid("Model asset is missing; reimport it to take new shots"))?;
    if !canonical.starts_with(root.canonicalize()?.join("canvas/models")) || !canonical.is_file() {
        return Err(invalid("Model is outside managed storage"));
    }
    Ok(ImageAsset {
        id,
        file_path: canonical.to_string_lossy().into_owned(),
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_only_the_supported_portable_metadata_from_the_default_scene() {
        let mut doc = serde_json::json!({"asset":{"version":"2.0"}, "scene":1,
            "scenes":[{},{"extras":{"astroStudioModel":{"version":1,"unit":"mm","grounded":false,"studioEnvironment":true}}}]});
        let data = validate(&glb(doc.clone(), &[])).unwrap().unwrap();
        assert_eq!(data.unit, "mm");
        assert!(!data.grounded && data.studio_environment);
        doc["scenes"][1]["extras"]["astroStudioModel"]["version"] = Value::from(2);
        assert!(validate(&glb(doc, &[])).unwrap().is_none());
    }

    #[test]
    fn accepts_glb_with_large_binary_buffers_without_relaxing_embedded_asset_rules() {
        const LENGTH: usize = 64 * 1024 * 1024;
        let mut data = glb(
            serde_json::json!({"asset":{"version":"2.0"},"buffers":[{"byteLength":LENGTH}]}),
            &[],
        );
        let total = data.len() + 8 + LENGTH;
        data[8..12].copy_from_slice(&(total as u32).to_le_bytes());
        data.extend((LENGTH as u32).to_le_bytes());
        data.extend(0x004e4942u32.to_le_bytes());
        data.resize(total, 0);
        validate(&data).unwrap();
    }

    #[test]
    fn rejects_oversized_models_before_read_or_publication() {
        let tmp = crate::storage::temporary(&std::env::temp_dir(), "oversize-models").unwrap();
        let db = Database::open(Path::new(":memory:")).unwrap();
        for name in ["file.glb", "file.json"] {
            let file = tmp.0.join(name);
            fs::File::create(&file)
                .unwrap()
                .set_len(256 * 1024 * 1024 + 1)
                .unwrap();
            assert!(matches!(import(&db, &tmp.0, &file),
                Err(AppError::Validation { message }) if message == "modelTooLarge"));
        }
        assert!(!tmp.0.join("canvas").exists());
    }

    pub(crate) fn glb(doc: Value, bin: &[u8]) -> Vec<u8> {
        let mut json = serde_json::to_vec(&doc).unwrap();
        while !json.len().is_multiple_of(4) {
            json.push(b' ');
        }
        let len = 20 + json.len() + if bin.is_empty() { 0 } else { 8 + bin.len() };
        let mut bytes = b"glTF".to_vec();
        for value in [2, len as u32, json.len() as u32, 0x4e4f534a] {
            bytes.extend(value.to_le_bytes());
        }
        bytes.extend(json);
        if !bin.is_empty() {
            bytes.extend((bin.len() as u32).to_le_bytes());
            bytes.extend(0x004e4942u32.to_le_bytes());
            bytes.extend(bin);
        }
        bytes
    }
    #[test]
    fn three_scene_import_copies_registered_json_and_rejects_external_images() {
        use crate::canvas::test_support::{remove_temp_test_db, temp_test_db};
        let (db, db_path) = temp_test_db("object-scene-import");
        let root = db_path.with_extension("assets");
        fs::create_dir_all(&root).unwrap();
        let original = root.join("original.JSON");
        let mut scene = serde_json::json!({
            "metadata": {"type": "Object"}, "object": {"type": "Scene"}
        });
        fs::write(&original, scene.to_string()).unwrap();
        let asset = import(&db, &root, &original).unwrap();
        fs::remove_file(&original).unwrap();
        let restored = resolve(&db, &root, asset.id).unwrap();
        assert!(restored.file_path.ends_with(".json"));
        assert_eq!(
            fs::read_to_string(restored.file_path).unwrap(),
            scene.to_string()
        );
        scene["images"] = serde_json::json!([{"url":"texture.png"}]);
        fs::write(&original, scene.to_string()).unwrap();
        assert!(import(&db, &root, &original).is_err());
        fs::remove_dir_all(root).unwrap();
        drop(db);
        remove_temp_test_db(db_path);
    }

    #[test]
    fn validates_before_publication() {
        let good = glb(
            serde_json::json!({"asset":{"version":"2.0"},"buffers":[{"byteLength":4}],"bufferViews":[{"buffer":0,"byteLength":4}]}),
            &[0; 4],
        );
        assert!(validate(&good).is_ok());
        assert!(validate(&good[..good.len() - 1]).is_err());
        for extra in [
            serde_json::json!({"buffers":[{"uri":"missing.bin","byteLength":4}]}),
            serde_json::json!({"images":[{"uri":"https://example.test/texture"}]}),
            serde_json::json!({"bufferViews":[{"buffer":0,"byteLength":10}]}),
        ] {
            let mut doc = serde_json::json!({"asset":{"version":"2.0"}});
            doc.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            assert!(validate(&glb(doc, &[])).is_err());
        }
    }
}
