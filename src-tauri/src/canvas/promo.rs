//! Versioned poster envelopes stay lossless across native round trips. Paths in
//! the editor are display caches; the asset registry owns their locations.
use crate::{
    error::AppError,
    models::{CanvasDocumentContent, MissingCanvasAsset},
    storage::assets::{resolve_document_asset, FormerRoots},
};
use rusqlite::{Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::{collections::HashSet, path::Path};

pub(super) fn invalid(message: impl Into<String>) -> AppError {
    AppError::Validation {
        message: message.into(),
    }
}
pub(super) fn supported(promo: &Value) -> bool {
    promo.get("schemaVersion").and_then(Value::as_u64) == Some(1)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Envelope<'a> {
    active_variant_id: &'a str,
    #[serde(borrow)]
    variants: Vec<Variant<'a>>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Variant<'a> {
    id: &'a str,
    slot_id: &'a str,
}
fn valid_id(value: &Value) -> bool {
    value.as_str().is_some_and(|s| !s.is_empty())
}
fn positive(value: &Value) -> bool {
    value.as_f64().is_some_and(|n| n > 0.0)
}
fn valid_asset(value: &Value) -> bool {
    valid_id(&value["id"])
        && value["path"].is_string()
        && positive(&value["width"])
        && positive(&value["height"])
}
fn valid_crop(value: &Value) -> bool {
    matches!(value["fit"].as_str(), Some("cover" | "contain" | "fill"))
        && ["x", "y"]
            .iter()
            .all(|k| value[k].as_f64().is_some_and(|n| (0.0..=1.0).contains(&n)))
}
fn valid_production_draft(draft: &Value) -> bool {
    matches!(draft["mode"].as_str(), Some("preserve" | "concept"))
        && draft["brief"].is_string()
        && ["model", "providerProfileId", "output", "resolution"]
            .iter()
            .all(|key| draft.get(*key).is_none_or(valid_id))
        && draft.get("reference").is_none_or(valid_asset)
}
fn valid_target(target: &Value) -> bool {
    valid_id(&target["slotId"])
        && valid_id(&target["variantId"])
        && positive(&target["width"])
        && positive(&target["height"])
        && valid_asset(&target["source"])
        && target.get("crop").is_none_or(valid_crop)
        && matches!(target["mode"].as_str(), Some("concept" | "preserve"))
        && (target["mode"] != "preserve" || target.get("foreground").is_some())
        && [
            "foreground",
            "inputImage",
            "inputForeground",
            "styleReference",
        ]
        .iter()
        .all(|k| target.get(*k).is_none_or(valid_asset))
}
pub(super) fn validate(content: &CanvasDocumentContent) -> Result<(), AppError> {
    for request in &content.generation_requests {
        if request
            .get("promoTarget")
            .is_some_and(|t| !valid_id(&request["request_id"]) || !valid_target(t))
            || request.get("promoCandidates").is_some_and(|cs| {
                request.get("promoTarget").is_none()
                    || !cs.as_array().is_some_and(|items| {
                        items.iter().all(|c| {
                            valid_asset(&c["image"])
                                && c["imageId"] == c["image"]["id"]
                                && c["requestId"] == request["request_id"]
                        })
                    })
            })
        {
            return Err(invalid("Invalid poster request or candidate"));
        }
    }
    let Some(value) = content.promo.as_ref() else {
        return Ok(());
    };
    if !supported(value) {
        return Err(invalid("Unsupported poster version"));
    }
    let envelope = Envelope::deserialize(value).map_err(|_| invalid("Invalid poster variants"))?;
    if !value.get("layout").is_some_and(Value::is_object) || envelope.variants.is_empty() {
        return Err(invalid("Poster needs a layout and at least one variant"));
    }
    let objects: HashSet<_> = content
        .layers
        .iter()
        .flat_map(|l| l.objects.iter().map(|o| o.id.as_str()))
        .collect();
    if !(1.0..=8192.0).contains(&content.frame.width)
        || !(1.0..=8192.0).contains(&content.frame.height)
        || content.frame.width * content.frame.height > 16_777_216.0
    {
        return Err(invalid("Poster frame exceeds the supported pixel budget"));
    }
    for layer in &content.layers {
        for o in &layer.objects {
            if [o.x, o.y, o.width, o.height, o.rotation]
                .into_iter()
                .flatten()
                .any(|n| !n.is_finite())
            {
                return Err(invalid("Invalid poster object transform"));
            }
        }
    }
    let layout = &value["layout"];
    if !layout["roles"].is_object()
        || !layout["groups"].is_array()
        || !layout["lockedIds"].is_array()
    {
        return Err(invalid("Poster layout needs roles, groups and lockedIds"));
    }
    if let Some(model) = value.get("model") {
        for field in ["features", "references", "revisions", "cameras"] {
            if !model[field].is_array() {
                return Err(invalid(format!("Invalid poster model field {field}")));
            }
        }
        if !model["draft"]["parts"].is_array()
            || !model["draft"]["scale"].as_f64().is_some_and(|n| n > 0.0)
            || !model["draft"]["heading"].is_number()
            || !model["draft"]["grounded"].is_boolean()
            || !matches!(model["draft"]["upAxis"].as_str(), Some("Y" | "Z"))
            || !matches!(model["draft"]["unit"].as_str(), Some("relative" | "mm"))
        {
            return Err(invalid("Invalid poster model draft"));
        }
        check_revisions(None, Some(value))?;
    }
    if let Some(map) = layout["roles"].as_object() {
        if map.iter().any(|(id, role)| {
            !objects.contains(id.as_str())
                || !matches!(
                    role.as_str(),
                    Some("hero" | "title" | "detail" | "body" | "logo" | "shape" | "image")
                )
        }) {
            return Err(invalid("Unknown poster role target"));
        }
    }
    let check_ids = |ids: &Value| {
        ids.as_array().is_some_and(|items| {
            items
                .iter()
                .all(|v| v.as_str().is_some_and(|id| objects.contains(id)))
        })
    };
    if layout.get("lockedIds").is_some() && !check_ids(&layout["lockedIds"]) {
        return Err(invalid("Unknown locked poster object"));
    }
    if let Some(groups) = layout["groups"].as_array() {
        let mut group_ids = HashSet::new();
        if groups.iter().any(|g| {
            g["name"].as_str().is_none()
                || !g["id"]
                    .as_str()
                    .is_some_and(|id| !id.is_empty() && group_ids.insert(id))
                || !check_ids(&g["objectIds"])
        }) {
            return Err(invalid("Unknown poster group member"));
        }
    }
    for variant in value["variants"].as_array().unwrap() {
        if !variant["label"].is_string()
            || !variant.get("crop").is_none_or(valid_crop)
            || !variant
                .get("productionDraft")
                .is_none_or(valid_production_draft)
            || !["source", "foreground", "accepted"]
                .iter()
                .all(|k| variant.get(*k).is_none_or(valid_asset))
        {
            return Err(invalid("Invalid poster variant assets or crop"));
        }
    }
    let mut ids = HashSet::new();
    for variant in envelope.variants {
        if variant.id.is_empty() || !ids.insert(variant.id) || !objects.contains(variant.slot_id) {
            return Err(invalid("Duplicate variant or missing main visual slot"));
        }
    }
    if !ids.contains(envelope.active_variant_id) {
        return Err(invalid("Unknown active poster variant"));
    }
    Ok(())
}

// The outer path field belongs to the asset only for these wire shapes.
// Ordinary ids (e.g. partId) or arbitrary text named "path" are never files.
pub(crate) fn asset_identity(map: &Map<String, Value>) -> Option<(&'static str, &str)> {
    map.get("modelAssetId")
        .and_then(Value::as_str)
        .map(|id| ("model", id))
        .or_else(|| {
            map.get("assetId")
                .and_then(Value::as_str)
                .map(|id| ("image", id))
        })
        .or_else(|| {
            (map.contains_key("width") && map.contains_key("height"))
                .then(|| map.get("id")?.as_str())
                .flatten()
                .map(|id| ("image", id))
        })
}
fn visit(
    value: &mut Value,
    role: &str,
    f: &mut impl FnMut(&str, &str, &str, &mut Value) -> Result<(), AppError>,
) -> Result<(), AppError> {
    match value {
        Value::Object(map) => {
            if map.contains_key("path") {
                if let Some((kind, id)) = asset_identity(map) {
                    let id = id.to_owned();
                    f(role, kind, &id, map.get_mut("path").unwrap())?;
                }
            }
            for (key, child) in map {
                visit(child, &format!("{role}/{key}"), f)?;
            }
        }
        Value::Array(list) => {
            for (i, v) in list.iter_mut().enumerate() {
                visit(v, &format!("{role}/{i}"), f)?;
            }
        }
        _ => {}
    }
    Ok(())
}
fn visit_content(
    content: &mut CanvasDocumentContent,
    mut f: impl FnMut(&str, &str, &str, &mut Value) -> Result<(), AppError>,
) -> Result<(), AppError> {
    if let Some(promo) = &mut content.promo {
        visit(promo, "promo", &mut f)?;
    }
    for request in &mut content.generation_requests {
        for key in ["promoTarget", "promoCandidates"] {
            if let Some(value) = request.get_mut(key) {
                visit(value, key, &mut f)?;
            }
        }
    }
    Ok(())
}

pub(super) fn normalize(
    conn: &Connection,
    root: &Path,
    content: &mut CanvasDocumentContent,
    loading: bool,
) -> Result<Vec<MissingCanvasAsset>, AppError> {
    let mut missing = Vec::new();
    let former = FormerRoots::read(conn)?;
    visit_content(content, |role, kind, id, stored| {
        let old = stored
            .as_str()
            .ok_or_else(|| invalid("Invalid poster asset path"))?;
        let path = if kind == "model" {
            conn.query_row(
                "SELECT file_path FROM promo_model_assets WHERE id=?1",
                [id],
                |row| row.get::<_, String>(0),
            )
            .optional()?
        } else {
            resolve_document_asset(conn, id, root, &former.resolve(root, old)?)?
        };
        if let Some(path) = path {
            if !Path::new(&path).is_file() {
                missing.push(MissingCanvasAsset {
                    object_id: role.into(),
                    asset_id: Some(id.into()),
                    image_path: path.clone(),
                });
            }
            *stored = Value::String(path);
        } else if loading {
            // A missing DB identity never authorizes an arbitrary supplied path.
            missing.push(MissingCanvasAsset {
                object_id: role.into(),
                asset_id: Some(id.into()),
                image_path: old.into(),
            });
            *stored = Value::String(String::new());
        } else {
            return Err(invalid(format!("Unknown {kind} asset in {role}")));
        }
        Ok(())
    })?;
    Ok(missing)
}

pub(super) fn index_references(
    conn: &Connection,
    document: &str,
    content: &CanvasDocumentContent,
) -> Result<(), AppError> {
    conn.execute(
        "DELETE FROM promo_asset_refs WHERE document_id=?1",
        [document],
    )?;
    if content.promo.is_none()
        && !content
            .generation_requests
            .iter()
            .any(|r| r.get("promoTarget").is_some())
    {
        return Ok(());
    }
    let mut stmt=conn.prepare("INSERT OR IGNORE INTO promo_asset_refs(document_id,role,kind,asset_id) VALUES(?1,?2,?3,?4)")?;
    // Revalidation inside the revision transaction serializes gallery deletion and save.
    visit_content(&mut content.clone(), |role, kind, id, _| {
        let sql = if kind == "image" {
            "SELECT EXISTS(SELECT 1 FROM library_assets WHERE id=?1)"
        } else {
            "SELECT EXISTS(SELECT 1 FROM promo_model_assets WHERE id=?1)"
        };
        if !conn.query_row(sql, [id], |r| r.get::<_, bool>(0))? {
            return Err(invalid("Poster asset disappeared during save"));
        }
        stmt.execute(rusqlite::params![document, role, kind, id])?;
        Ok(())
    })
}

// Only immutable entries present in both snapshots are compared. Undo may
// remove a camera or revision, and all paths can change during library moves.
pub(super) fn check_revisions(
    previous: Option<&Value>,
    next: Option<&Value>,
) -> Result<(), AppError> {
    let Some(new) = next.and_then(|p| p.get("model")) else {
        return Ok(());
    };
    let previous_model = previous.and_then(|p| p.get("model"));
    for key in ["revisions", "cameras"] {
        let old = previous_model.and_then(|model| model[key].as_array());
        let Some(new) = new[key].as_array() else {
            continue;
        };
        let old: std::collections::HashMap<_, _> = old
            .into_iter()
            .flatten()
            .filter_map(|v| Some((v["id"].as_str()?, v)))
            .collect();
        let mut ids = HashSet::new();
        for entry in new {
            let id = entry["id"]
                .as_str()
                .filter(|s| !s.is_empty())
                .ok_or_else(|| invalid("Missing model or camera version ID"))?;
            if !ids.insert(id) {
                return Err(invalid("Duplicate model or camera version"));
            }
            if let Some(previous) = old.get(id) {
                if *previous != entry {
                    let mut first = (*previous).clone();
                    let mut second = entry.clone();
                    for value in [&mut first, &mut second] {
                        visit(value, key, &mut |_, _, _, p| {
                            *p = Value::Null;
                            Ok(())
                        })?;
                    }
                    if first != second {
                        return Err(invalid("A confirmed model or camera must receive a new version ID when changed"));
                    }
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn shared_cross_language_document_retains_slots_and_layout_after_native_round_trip() {
        let raw: Value = serde_json::from_str(include_str!(
            "../../../shared/fixtures/promo-document.v1.json"
        ))
        .unwrap();
        let document: CanvasDocumentContent = serde_json::from_value(raw.clone()).unwrap();
        validate(&document).unwrap();
        assert_eq!(
            raw["promo"],
            serde_json::to_value(document).unwrap()["promo"]
        );
    }
    #[test]
    fn referenced_revisions_can_relocate_but_cannot_change_geometry_or_camera_under_one_id() {
        let original = json!({"model":{"revisions":[{"id":"v1","draft":{"source":{"modelAssetId":"model","path":"old"},"scale":1}}],"cameras":[{"id":"cam","fov":45}]}});
        let mut next = original.clone();
        next["model"]["revisions"][0]["draft"]["source"]["path"] = "new".into();
        assert!(check_revisions(Some(&original), Some(&next)).is_ok());
        next["model"]["revisions"][0]["draft"]["scale"] = 2.into();
        assert!(check_revisions(Some(&original), Some(&next)).is_err());
        next["model"]["revisions"][0]["id"] = "v2".into();
        assert!(check_revisions(Some(&original), Some(&next)).is_ok());
        next["model"]["cameras"][0]["fov"] = 60.into();
        assert!(check_revisions(Some(&original), Some(&next)).is_err());
    }
}
