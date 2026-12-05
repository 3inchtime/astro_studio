use super::*;

#[test]
fn canvas_export_registers_its_source_for_image_editing() {
    let dir = std::env::temp_dir().join(format!(
        "astro-canvas-export-registry-{}",
        uuid::Uuid::new_v4()
    ));
    fs::create_dir_all(&dir).unwrap();
    let file_path = dir.join("frame.png");
    let registry = crate::source_images::SelectedImageRegistry::default();
    let bytes = decode_base64_bytes("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==").unwrap();
    let registered = write_registered_canvas_export(&file_path, &bytes, &registry).unwrap();
    assert!(registry.contains_path(Path::new(&registered)).unwrap());
    assert_eq!(fs::read(&registered).unwrap(), bytes);
    assert_eq!(Path::new(&registered), file_path.canonicalize().unwrap());
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn save_canvas_export_writes_png_file() {
    let dir = std::env::temp_dir().join(format!(
        "astro-studio-canvas-export-test-{}",
        uuid::Uuid::new_v4()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let registry = SelectedImageRegistry::default();
    let document_id = uuid::Uuid::new_v4().to_string();
    let png_data = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==";
    let file_path = save(&dir, &document_id, png_data, &registry).unwrap();
    assert!(Path::new(&file_path).starts_with(
        dir.canonicalize()
            .unwrap()
            .join("canvas/exports")
            .join(&document_id)
    ));
    assert_eq!(
        fs::read(&file_path).unwrap(),
        decode_base64_bytes(png_data).unwrap()
    );
    assert!(registry.contains_path(Path::new(&file_path)).unwrap());
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn save_canvas_export_rejects_document_id_path_traversal() {
    let result = validate_canvas_document_id_component("../escaped-export");

    assert!(matches!(result, Err(AppError::Validation { .. })));
}

#[test]
fn poster_export_cancel_and_repeat_do_not_add_library_assets() {
    use super::super::test_support::{remove_temp_test_db, temp_test_db};
    use base64::{engine::general_purpose::STANDARD, Engine};

    let dir = std::env::temp_dir().join(format!("astro-poster-export-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let (db, db_path) = temp_test_db("astro-poster-export");
    let image = image::RgbaImage::from_pixel(2, 2, image::Rgba([40, 80, 120, 255]));
    let mut buf = std::io::Cursor::new(Vec::new());
    image.write_to(&mut buf, image::ImageFormat::Png).unwrap();
    let png = STANDARD.encode(buf.get_ref());
    assert!(!write_poster_export(None, &png).unwrap());
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
    let dest = dir.join("poster.png");
    assert!(write_poster_export(Some(&dest), &png).unwrap());
    assert!(write_poster_export(Some(&dest), "invalid").is_err());
    assert!(write_poster_export(Some(&dest), &png).unwrap());
    assert_eq!(std::fs::read(&dest).unwrap(), *buf.get_ref());
    assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
    assert_eq!(
        db.connection()
            .unwrap()
            .query_row("SELECT COUNT(*) FROM canvas_assets", [], |row| row
                .get::<_, i64>(0))
            .unwrap(),
        0
    );
    std::fs::remove_dir_all(dir).unwrap();
    drop(db);
    remove_temp_test_db(db_path);
}

#[test]
fn series_contains_each_named_png_and_preserves_previous_file_on_failure() {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use std::io::Read;
    let dir = std::env::temp_dir().join(format!("astro-series-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir(&dir).unwrap();
    let saved = dir.join("views.zip");
    let picture = image::RgbaImage::from_pixel(1, 1, image::Rgba([6, 42, 87, 255]));
    let mut data = std::io::Cursor::new(Vec::new());
    picture
        .write_to(&mut data, image::ImageFormat::Png)
        .unwrap();
    let png = STANDARD.encode(data.get_ref());
    let mut entries: Vec<_> = ["01 - 门廊.png", "02 - 门廊.png"]
        .into_iter()
        .map(|name| PosterExportEntry {
            name: name.into(),
            png: png.clone(),
        })
        .collect();
    write_poster_series(&saved, &entries).unwrap();
    let bytes = std::fs::read(&saved).unwrap();
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(&bytes)).unwrap();
    assert_eq!(archive.len(), 2);
    for item in &entries {
        let mut found = Vec::new();
        archive
            .by_name(&item.name)
            .unwrap()
            .read_to_end(&mut found)
            .unwrap();
        assert_eq!(&found, data.get_ref());
    }
    entries[1].name = "../outside.png".into();
    assert!(write_poster_series(&saved, &entries).is_err());
    assert_eq!(std::fs::read(&saved).unwrap(), bytes);
    entries[1].name = entries[0].name.clone();
    assert!(write_poster_series(&saved, &entries).is_err());
    std::fs::remove_dir_all(dir).unwrap();
}
