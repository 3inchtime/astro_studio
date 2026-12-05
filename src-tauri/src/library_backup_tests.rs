use super::*;
use serde_json::json;

struct Fixture {
    db: Database,
    paths: StoragePaths,
    _root: TempDir,
}
impl Fixture {
    fn new() -> Self {
        let root =
            std::env::temp_dir().join(format!("backup-integration-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(root.join("assets/images")).unwrap();
        let paths = StoragePaths::new(
            root.join("bootstrap"),
            root.join("live.db"),
            root.join("assets"),
        )
        .unwrap();
        let db = Database::open(&paths.database).unwrap();
        db.run_library_migrations(Some(&paths.assets)).unwrap();
        Self {
            db,
            paths,
            _root: TempDir(root),
        }
    }
    fn image(&self, relative: &str, color: [u8; 4]) -> PathBuf {
        let p = self._root.0.join(relative);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        image::RgbaImage::from_pixel(320, 160, image::Rgba(color))
            .save(&p)
            .unwrap();
        p
    }
    fn operation(&self) -> OperationGuard {
        Operations::default()
            .begin(&uuid::Uuid::new_v4().to_string())
            .unwrap()
    }
    fn archive(&self) -> PathBuf {
        let path = self
            ._root
            .0
            .join(format!("{}.astrobackup", uuid::Uuid::new_v4()));
        create_archive(
            &self.db,
            &self.paths,
            &path,
            &self.operation(),
            &|_, _, _| {},
        )
        .unwrap();
        path
    }
    fn add_generation(&self, id: &str) {
        self.db.conn.lock().unwrap().execute("INSERT INTO generations(id,prompt,engine,status) VALUES(?1,'preserve prompt','gpt-image-2','completed')",[id]).unwrap();
    }
    fn add_image(&self, id: &str, generation: &str, image: &Path, thumb: Option<&Path>) {
        self.db.conn.lock().unwrap().execute("INSERT INTO images(id,generation_id,file_path,thumbnail_path,width,height,file_size) VALUES(?1,?2,?3,?4,320,160,?5)",params![id,generation,image.to_string_lossy(),thumb.map(|p|p.to_string_lossy().into_owned()),fs::metadata(image).unwrap().len()]).unwrap();
    }
}

#[test]
fn backup_roundtrip_preserves_canvas_external_sources_multi_images_trash_and_projects() {
    let f = Fixture::new();
    let first = f.image("assets/images/a.png", [255, 0, 0, 255]);
    let second = f.image("assets/images/b.png", [0, 0, 255, 255]);
    let external = f.image("external/reference.png", [0, 255, 0, 255]);
    f.add_generation("g");
    f.add_generation("trashed");
    f.add_image("i1", "g", &first, Some(&first));
    f.add_image("i2", "g", &second, Some(&second));
    f.add_image("i3", "trashed", &first, Some(&first));
    let document = f.paths.assets.join("canvas/doc.json");
    fs::create_dir_all(document.parent().unwrap()).unwrap();
    let text = format!(
        "A literal path in text must remain unchanged: {}",
        external.display()
    );
    let canvas = json!({"version":2,"layers":[{"objects":[{"type":"image","image_path":external},{"type":"text","text":text}]}],"generation_requests":[{"source_image_path":external,"prompt":text,"parameters":{"advancedOptions":{"markupPath":external}}}]});
    fs::write(&document, serde_json::to_vec(&canvas).unwrap()).unwrap();
    {
        let conn = f.db.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO projects(id,name) VALUES('p','Portable project')",
            [],
        )
        .unwrap();
        conn.execute("INSERT INTO conversations(id,title,project_id) VALUES('c','Portable conversation','p')",[]).unwrap();
        conn.execute("UPDATE generations SET conversation_id='c',source_image_paths=?1,source_image_count=1 WHERE id='g'",[json!([external]).to_string()]).unwrap();
        conn.execute(
            "UPDATE generations SET deleted_at='2026-01-01T00:00:00Z' WHERE id='trashed'",
            [],
        )
        .unwrap();
        conn.execute("INSERT INTO canvas_documents(id,project_id,name,document_path,width,height) VALUES('canvas','p','Canvas',?1,320,160)",[document.to_string_lossy().as_ref()]).unwrap();
        conn.execute(
            "INSERT INTO folders(id,name) VALUES('folder','Collection')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO folder_images(folder_id,image_id) VALUES('folder','i2')",
            [],
        )
        .unwrap();
        conn.execute("INSERT INTO prompt_extractions(id,image_path,prompt,llm_config_id) VALUES('extract',?1,'original text','llm')",[external.to_string_lossy().as_ref()]).unwrap();
    }
    let archive = f.archive();
    let destination = restore_archive(&f.paths, &archive, &f.operation(), &|_, _, _| {}).unwrap();
    let restored = Database::open(&destination.join("library.db")).unwrap();
    let conn = restored.conn.lock().unwrap();
    assert_eq!(
        conn.query_row("SELECT COUNT(*) FROM images", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        3
    );
    assert_eq!(
        conn.query_row(
            "SELECT COUNT(*) FROM generations WHERE deleted_at IS NOT NULL",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        1
    );
    assert_eq!(
        conn.query_row(
            "SELECT project_id FROM conversations WHERE id='c'",
            [],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        "p"
    );
    assert_eq!(
        conn.query_row(
            "SELECT image_id FROM folder_images WHERE folder_id='folder'",
            [],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        "i2"
    );
    for (id, original) in [("i1", &first), ("i2", &second)] {
        let path: String = conn
            .query_row("SELECT file_path FROM images WHERE id=?1", [id], |r| {
                r.get(0)
            })
            .unwrap();
        assert!(Path::new(&path).starts_with(&destination));
        assert_eq!(fs::read(path).unwrap(), fs::read(original).unwrap());
    }
    let source: String = conn
        .query_row(
            "SELECT source_image_paths FROM generations WHERE id='g'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let source: Vec<String> = serde_json::from_str(&source).unwrap();
    assert!(Path::new(&source[0]).starts_with(&destination));
    assert_eq!(fs::read(&source[0]).unwrap(), fs::read(&external).unwrap());
    let canvas_path: String = conn
        .query_row(
            "SELECT document_path FROM canvas_documents WHERE id='canvas'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let saved: Value = serde_json::from_slice(&fs::read(canvas_path).unwrap()).unwrap();
    assert_eq!(saved["layers"][0]["objects"][1]["text"], text);
    assert_eq!(saved["generation_requests"][0]["prompt"], text);
    for p in [
        &saved["layers"][0]["objects"][0]["image_path"],
        &saved["generation_requests"][0]["source_image_path"],
        &saved["generation_requests"][0]["parameters"]["advancedOptions"]["markupPath"],
    ] {
        assert!(Path::new(p.as_str().unwrap()).starts_with(&destination));
        assert!(Path::new(p.as_str().unwrap()).is_file());
    }
    let extraction: String = conn
        .query_row(
            "SELECT image_path FROM prompt_extractions WHERE id='extract'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert!(Path::new(&extraction).starts_with(&destination));
    assert!(!f.paths.bootstrap.join("active-library.json").exists());
    assert_eq!(
        fs::read(&document).unwrap(),
        serde_json::to_vec(&canvas).unwrap()
    );
}

#[test]
fn null_and_missing_thumbnails_rebuild_without_mutating_live_rows() {
    let f = Fixture::new();
    let original = f.image("assets/images/original.png", [3, 17, 231, 255]);
    f.add_generation("g");
    let missing = f.paths.assets.join("images/missing-thumb.png");
    f.add_image("null", "g", &original, None);
    f.add_image("missing", "g", &original, Some(&missing));
    let archive = f.archive();
    let destination = restore_archive(&f.paths, &archive, &f.operation(), &|_, _, _| {}).unwrap();
    let restored = Database::open(&destination.join("library.db")).unwrap();
    let conn = restored.conn.lock().unwrap();
    for id in ["null", "missing"] {
        let p: String = conn
            .query_row("SELECT thumbnail_path FROM images WHERE id=?1", [id], |r| {
                r.get(0)
            })
            .unwrap();
        let thumb = image::open(&p).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (256, 128));
        assert!(Path::new(&p).starts_with(&destination));
    }
    assert!(f
        .db
        .conn
        .lock()
        .unwrap()
        .query_row(
            "SELECT thumbnail_path FROM images WHERE id='null'",
            [],
            |r| r.get::<_, Option<String>>(0)
        )
        .unwrap()
        .is_none());
    assert!(!missing.exists());
}

#[test]
fn backup_missing_original_or_external_reference_is_rejected_without_publication() {
    for source in [false, true] {
        let f = Fixture::new();
        f.add_generation("g");
        let original = f.image("assets/images/original.png", [1, 2, 3, 255]);
        f.add_image("i", "g", &original, Some(&original));
        if source {
            f.db.conn
                .lock()
                .unwrap()
                .execute(
                    "UPDATE generations SET source_image_paths=?1",
                    [json!([f._root.0.join("external/missing.png")]).to_string()],
                )
                .unwrap();
        } else {
            fs::remove_file(original).unwrap();
        }
        let target = f._root.0.join("failed.astrobackup");
        assert!(create_archive(&f.db, &f.paths, &target, &f.operation(), &|_, _, _| {}).is_err());
        assert!(!target.exists());
        assert!(!f.paths.bootstrap.join("active-library.json").exists());
    }
}

fn archive_entries(path: &Path) -> Vec<(String, Vec<u8>)> {
    let mut zip = ZipArchive::new(File::open(path).unwrap()).unwrap();
    (0..zip.len())
        .map(|i| {
            let mut f = zip.by_index(i).unwrap();
            let name = f.name().into();
            let mut bytes = vec![];
            f.read_to_end(&mut bytes).unwrap();
            (name, bytes)
        })
        .collect()
}
fn write_entries(path: &Path, entries: &[(String, Vec<u8>)]) {
    let mut zip = ZipWriter::new(File::create(path).unwrap());
    for (name, bytes) in entries {
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(bytes).unwrap();
    }
    zip.finish().unwrap();
}

#[test]
fn restore_rejects_a_checksummed_database_pointing_to_missing_asset() {
    let f = Fixture::new();
    f.add_generation("g");
    let original = f.image("assets/images/original.png", [1, 2, 3, 255]);
    f.add_image("i", "g", &original, Some(&original));
    let good = f.archive();
    let mut entries = archive_entries(&good);
    let db_file = f._root.0.join("tampered.db");
    fs::write(
        &db_file,
        &entries.iter().find(|(n, _)| n == "library.db").unwrap().1,
    )
    .unwrap();
    {
        let conn = Connection::open(&db_file).unwrap();
        conn.execute(
            "UPDATE images SET file_path='assets/images/not-in-archive.png'",
            [],
        )
        .unwrap();
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)")
            .unwrap();
    }
    let bytes = fs::read(&db_file).unwrap();
    let (size, sha) = hash_file(&db_file).unwrap();
    entries
        .iter_mut()
        .find(|(n, _)| n == "library.db")
        .unwrap()
        .1 = bytes;
    let manifest = &mut entries
        .iter_mut()
        .find(|(n, _)| n == "manifest.json")
        .unwrap()
        .1;
    let mut m: BackupManifest = serde_json::from_slice(manifest).unwrap();
    let db = m.files.iter_mut().find(|f| f.name == "library.db").unwrap();
    db.size = size;
    db.sha256 = sha;
    *manifest = serde_json::to_vec(&m).unwrap();
    let bad = f._root.0.join("missing.astrobackup");
    write_entries(&bad, &entries);
    assert!(inspect_archive(&bad).is_ok());
    assert!(restore_archive(&f.paths, &bad, &f.operation(), &|_, _, _| {}).is_err());
    assert!(!f.paths.bootstrap.join("active-library.json").exists());
}

#[test]
fn archive_inspection_rejects_corruption_and_unsupported_versions() {
    let f = Fixture::new();
    let archive = f.archive();
    let original = archive_entries(&archive);
    for variant in ["checksum", "version", "schema", "traversal"] {
        let mut entries = original.clone();
        if variant == "checksum" {
            entries
                .iter_mut()
                .find(|(n, _)| n == "library.db")
                .unwrap()
                .1[100] ^= 1;
        } else if variant == "traversal" {
            entries.push(("../outside".into(), b"no".to_vec()));
        } else {
            let bytes = &mut entries
                .iter_mut()
                .find(|(n, _)| n == "manifest.json")
                .unwrap()
                .1;
            let mut m: Value = serde_json::from_slice(bytes).unwrap();
            m[if variant == "version" {
                "version"
            } else {
                "schema_version"
            }] = json!(999);
            *bytes = serde_json::to_vec(&m).unwrap();
        }
        let bad = f._root.0.join(format!("{variant}.zip"));
        write_entries(&bad, &entries);
        assert!(inspect_archive(&bad).is_err(), "accepted {variant}");
    }
}

#[test]
fn archive_inspection_rejects_symlink_and_duplicate_names() {
    let f = Fixture::new();
    let symlink = f._root.0.join("symlink.zip");
    {
        let mut zip = ZipWriter::new(File::create(&symlink).unwrap());
        zip.add_symlink("assets/escape", "/etc/passwd", SimpleFileOptions::default())
            .unwrap();
        zip.finish().unwrap();
    }
    assert!(inspect_archive(&symlink).is_err());
    let duplicate = f._root.0.join("duplicate.zip");
    write_entries(
        &duplicate,
        &[
            ("library.db".into(), vec![1]),
            ("duplicx.db".into(), vec![2]),
        ],
    );
    let mut bytes = fs::read(&duplicate).unwrap();
    let needle = b"duplicx.db";
    for i in 0..bytes.len() - needle.len() {
        if &bytes[i..i + needle.len()] == needle {
            bytes[i..i + needle.len()].copy_from_slice(b"library.db");
        }
    }
    fs::write(&duplicate, bytes).unwrap();
    assert!(inspect_archive(&duplicate).is_err());
}

#[test]
fn nested_profile_and_llm_credentials_are_removed_from_portable_database() {
    let f = Fixture::new();
    f.db.set_setting("model_provider_profiles::gpt-image-2",&json!([{"id":"profile","name":"Preserve name","api_key":"UNIQUE_API_SECRET","endpoint_settings":{"base_url":" HTTPS://user:UNIQUE_PASSWORD@example.org/v1?client_secret=UNIQUE_QUERY_SECRET&subscription-key=UNIQUE_SUBSCRIPTION_SECRET&X-Amz-Signature=UNIQUE_SIGNATURE_SECRET&access_key=UNIQUE_ACCESS_SECRET&api-version=2026#UNIQUE_FRAGMENT_SECRET"}}]).to_string()).unwrap();
    f.db.set_setting(
        "llm_configs",
        &json!([{"id":"llm","api_key":"UNIQUE_LLM_SECRET"}]).to_string(),
    )
    .unwrap();
    let archive = f.archive();
    let db = archive_entries(&archive)
        .into_iter()
        .find(|(n, _)| n == "library.db")
        .unwrap()
        .1;
    for secret in [
        "UNIQUE_API_SECRET",
        "UNIQUE_PASSWORD",
        "UNIQUE_QUERY_SECRET",
        "UNIQUE_SUBSCRIPTION_SECRET",
        "UNIQUE_SIGNATURE_SECRET",
        "UNIQUE_ACCESS_SECRET",
        "UNIQUE_FRAGMENT_SECRET",
        "UNIQUE_LLM_SECRET",
    ] {
        assert!(
            !db.windows(secret.len()).any(|w| w == secret.as_bytes()),
            "leaked {secret}"
        );
    }
    assert!(db
        .windows("Preserve name".len())
        .any(|w| w == b"Preserve name"));
}

#[test]
fn portable_backup_and_restore_exclude_local_credentials_and_rollback_reopens_them() {
    let mut f = Fixture::new();
    let dir = f.paths.bootstrap.join("private");
    let open = |database: &Path| {
        Database::open_with_vault(
            database,
            std::sync::Arc::new(crate::credentials::LocalCredentialStore::new(dir.clone())),
        )
        .unwrap()
    };
    f.db = open(&f.paths.database);
    let key = "local-backup-marker-1856174";
    let group = "llm_configs";
    f.db.write_credential_json(
        group,
        &json!([{"id":"llm", "name":"My service", "api_key":key}]).to_string(),
    )
    .unwrap();
    let stored: Value = serde_json::from_str(&f.db.get_setting(group).unwrap().unwrap()).unwrap();
    let reference = stored[0]["credential_ref"].as_str().unwrap();
    assert!(dir.join("credentials.sqlite3").is_file());

    let archive = f.archive();
    for (name, bytes) in archive_entries(&archive) {
        assert!(!name.contains("credentials.sqlite3"), "{name}");
        for marker in [key, reference] {
            assert!(
                !bytes.windows(marker.len()).any(|w| w == marker.as_bytes()),
                "{name}"
            );
        }
    }
    let destination = restore_archive(&f.paths, &archive, &f.operation(), &|_, _, _| {}).unwrap();
    f.paths.activate(&destination).unwrap();
    let active_paths = || {
        StoragePaths::new(
            f.paths.bootstrap.clone(),
            f.paths.database.clone(),
            f.paths.assets.clone(),
        )
        .unwrap()
    };
    let read = |database: &Path| {
        let text = open(database).read_credential_json(group).unwrap().unwrap();
        serde_json::from_str::<Value>(&text).unwrap()
    };
    let restored = active_paths();
    assert_ne!(restored.database, f.paths.database);
    let restored_profile = read(&restored.database);
    assert_eq!(restored_profile[0]["api_key"], "");
    assert_eq!(restored_profile[0]["name"], "My service");
    restored.rollback().unwrap();
    let original = active_paths();
    assert_eq!(original.database, f.paths.database);
    assert_eq!(read(&original.database)[0]["api_key"], key);
}

#[test]
fn backup_rejects_an_asset_pointing_at_the_private_credential_store() {
    let mut f = Fixture::new();
    let private = f.paths.bootstrap.join("private");
    f.db = Database::open_with_vault(
        &f.paths.database,
        std::sync::Arc::new(crate::credentials::LocalCredentialStore::new(
            private.clone(),
        )),
    )
    .unwrap();
    f.db.write_credential_json(
        "llm_configs",
        &json!([{"id":"llm", "api_key":"private-test-marker"}]).to_string(),
    )
    .unwrap();
    let reference = private.join("credentials.sqlite3");
    #[cfg(unix)]
    let reference = {
        let alias = f._root.0.join("external-preview.png");
        std::os::unix::fs::symlink(&reference, &alias).unwrap();
        alias
    };
    f.add_generation("generation");
    f.add_image("image", "generation", &reference, Some(&reference));
    let target = f._root.0.join("private.astrobackup");
    let error =
        create_archive(&f.db, &f.paths, &target, &f.operation(), &|_, _, _| {}).unwrap_err();
    assert!(error.to_string().contains("Private API key storage"));
    assert!(!target.exists());
}

#[test]
fn restore_approval_is_bound_to_inspected_files_even_if_archive_is_replaced() {
    let f = Fixture::new();
    let archive = f.archive();
    let approved = inspect_archive(&archive).unwrap();
    f.add_generation("unapproved");
    let replacement = f.archive();
    fs::copy(replacement, &archive).unwrap();
    // Simulate replacement after the command's coarse file hash check.
    let outcome =
        restore_approved_archive(&f.paths, &archive, &approved, &f.operation(), &|_, _, _| {});
    assert!(
        outcome.is_err(),
        "a different valid archive must not replace the reviewed library"
    );
    assert!(!f.paths.bootstrap.join("active-library.json").exists());
}
#[test]
fn credential_url_signed_query_material_is_removed() {
    let mut value = json!({"url":"https://example.org/v1?access_key=LEAK_ACCESS&X-Amz-Credential=LEAK_ID&X-Amz-Signature=LEAK_SIGNATURE&api-version=2026"});
    scrub(&mut value);
    assert!(!value.to_string().contains("LEAK_"));
    assert!(value.to_string().contains("api-version=2026"));
}

#[test]
fn extraction_keeps_approved_hashes_after_archive_replacement_and_cleans_staging() {
    let f = Fixture::new();
    let archive = f.archive();
    let approved = inspect_archive(&archive).unwrap();
    f.add_generation("changed-after-final-check");
    let replacement = f.archive();
    fs::copy(replacement, &archive).unwrap();
    // The extraction boundary retains the approved manifest even if replacement
    // occurs after the final inspection but before opening the archive again.
    let result =
        restore_archive_manifest(&f.paths, &archive, &approved, &f.operation(), &|_, _, _| {});
    assert!(result.is_err());
    assert_eq!(
        fs::read_dir(f.paths.bootstrap.join("libraries"))
            .unwrap()
            .count(),
        0
    );
    assert!(!f.paths.bootstrap.join("active-library.json").exists());
}

#[test]
fn backup_roundtrip_keeps_managed_asset_identity_refs_and_revision() {
    let f = Fixture::new();
    let external = f.image("external/source.png", [1, 2, 3, 255]);
    let asset;
    let document = f.paths.assets.join("canvas/revision.json");
    {
        asset = crate::canvas_assets::import_asset(&f.db, &f.paths.assets, &external).unwrap();
        let conn = f.db.conn.lock().unwrap();
        let (relative, provenance): (String, String) = conn
            .query_row(
                "SELECT managed_path,external_source FROM library_assets WHERE id=?1",
                [&asset.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert!(relative.starts_with("canvas/assets/"));
        assert_eq!(
            Path::new(&provenance).canonicalize().unwrap(),
            external.canonicalize().unwrap()
        );
        conn.execute(
            "INSERT INTO projects(id,name) VALUES('project','Project')",
            [],
        )
        .unwrap();
        fs::write(&document,json!({"version":2,"layers":[{"objects":[{"id":"image","type":"image","asset_id":asset.id,"image_path":asset.file_path}]}]}).to_string()).unwrap();
        conn.execute("INSERT INTO canvas_documents(id,project_id,name,document_path,revision) VALUES('board','project','Board',?1,9)",[document.to_string_lossy().as_ref()]).unwrap();
        conn.execute("INSERT INTO canvas_asset_refs(document_id,object_id,asset_id) VALUES('board','image',?1)",[&asset.id]).unwrap();
    }
    let archive = f.archive();
    let raw = archive_entries(&archive)
        .into_iter()
        .find(|(n, _)| n == "library.db")
        .unwrap()
        .1;
    assert!(!raw
        .windows(external.to_string_lossy().len())
        .any(|part| part == external.to_string_lossy().as_bytes()));
    let destination = restore_archive(&f.paths, &archive, &f.operation(), &|_, _, _| {}).unwrap();
    fs::remove_file(&asset.file_path).unwrap();
    fs::remove_file(&external).unwrap();
    let restored = Database::open(&destination.join("library.db")).unwrap();
    let conn = restored.conn.lock().unwrap();
    let path = crate::canvas_assets::resolve_asset(&conn, &asset.id)
        .unwrap()
        .unwrap();
    assert!(Path::new(&path).starts_with(&destination));
    assert!(Path::new(&path).is_file());
    let (relative, source): (String, Option<String>) = conn
        .query_row(
            "SELECT managed_path,external_source FROM library_assets WHERE id=?1",
            [&asset.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(source, None);
    assert_eq!(destination.join("assets").join(relative), Path::new(&path));
    assert_eq!(Path::new(&path).canonicalize().unwrap(), Path::new(&path));

    assert_eq!(
        conn.query_row(
            "SELECT revision FROM canvas_documents WHERE id='board'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        9
    );
    assert_eq!(
        conn.query_row(
            "SELECT asset_id FROM canvas_asset_refs WHERE document_id='board'",
            [],
            |r| r.get::<_, String>(0)
        )
        .unwrap(),
        asset.id
    );
    let doc: String = conn
        .query_row(
            "SELECT document_path FROM canvas_documents WHERE id='board'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let content: Value = serde_json::from_slice(&fs::read(doc).unwrap()).unwrap();
    assert_eq!(content["layers"][0]["objects"][0]["asset_id"], asset.id);
    assert_eq!(content["layers"][0]["objects"][0]["image_path"], path);
}

#[test]
fn restore_pre_revision_backup_migrates_canvas_metadata_without_losing_content() {
    let f = Fixture::new();
    let document = f.paths.assets.join("old-board.json");
    let original = json!({"version":1,"layers":[],"legacy_note":"preserve"});
    fs::write(&document, original.to_string()).unwrap();
    {
        let conn = f.db.conn.lock().unwrap();
        conn.execute("INSERT INTO projects(id,name) VALUES('old','Old')", [])
            .unwrap();
        conn.execute("INSERT INTO canvas_documents(id,project_id,name,document_path) VALUES('old-board','old','Old board',?1)",[document.to_string_lossy().as_ref()]).unwrap();
    }
    let archive = f.archive();
    let mut entries = archive_entries(&archive);
    let db_file = f._root.0.join("old-schema.db");
    fs::write(
        &db_file,
        &entries.iter().find(|(n, _)| n == "library.db").unwrap().1,
    )
    .unwrap();
    {
        let conn = Connection::open(&db_file).unwrap();
        conn.execute_batch("DROP VIEW library_relative_paths; DROP VIEW library_assets;
        DROP TRIGGER images_managed_insert; DROP TRIGGER images_managed_path;
        DROP TRIGGER canvas_assets_managed_insert; DROP TRIGGER canvas_assets_managed_path;
        DROP TABLE library_asset_roots; DROP TABLE former_asset_roots; ALTER TABLE images DROP COLUMN managed_path;
        ALTER TABLE canvas_assets DROP COLUMN managed_path; ALTER TABLE canvas_assets DROP COLUMN external_source; DROP INDEX idx_images_file_path; DROP INDEX idx_images_thumbnail_path;").unwrap();
        // Later schema columns are stripped when present so this remains a real v18 fixture.
        let has_visual_context:bool=conn.query_row("SELECT EXISTS(SELECT 1 FROM pragma_table_info('prompt_agent_messages') WHERE name='visual_context_json')",[],|r|r.get(0)).unwrap();
        if has_visual_context {
            conn.execute_batch(
                "ALTER TABLE prompt_agent_messages DROP COLUMN visual_context_json;",
            )
            .unwrap();
        }
        conn.execute_batch("DROP TABLE promo_asset_refs; DROP TABLE promo_model_assets; DROP TABLE canvas_asset_refs; DROP TABLE canvas_assets; ALTER TABLE canvas_documents DROP COLUMN revision; DELETE FROM schema_migrations WHERE version>=19; PRAGMA wal_checkpoint(TRUNCATE);").unwrap();
    }
    entries
        .iter_mut()
        .find(|(n, _)| n == "library.db")
        .unwrap()
        .1 = fs::read(&db_file).unwrap();
    let manifest = &mut entries
        .iter_mut()
        .find(|(n, _)| n == "manifest.json")
        .unwrap()
        .1;
    let mut m: BackupManifest = serde_json::from_slice(manifest).unwrap();
    m.schema_version = 18;
    let (size, sha256) = hash_file(&db_file).unwrap();
    let database = m.files.iter_mut().find(|f| f.name == "library.db").unwrap();
    database.size = size;
    database.sha256 = sha256;
    *manifest = serde_json::to_vec(&m).unwrap();
    write_entries(&archive, &entries);
    let destination = restore_archive(&f.paths, &archive, &f.operation(), &|_, _, _| {}).unwrap();
    let restored = Database::open(&destination.join("library.db")).unwrap();
    let conn = restored.conn.lock().unwrap();
    let (path, revision): (String, i64) = conn
        .query_row(
            "SELECT document_path,revision FROM canvas_documents WHERE id='old-board'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(revision, 0);
    assert_eq!(
        serde_json::from_slice::<Value>(&fs::read(path).unwrap()).unwrap(),
        original
    );
    assert_eq!(
        conn.query_row("SELECT COUNT(*) FROM canvas_assets", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn restored_managed_edit_source_reopens_at_canonical_root_then_rolls_back() {
    let f = Fixture::new();
    let source = f.image("assets/images/replay.png", [42, 19, 28, 255]);
    f.add_generation("source");
    f.add_image("asset", "source", &source, Some(&source));
    f.add_generation("edit");
    let input = serde_json::json!([source]).to_string();
    f.db.conn
        .lock()
        .unwrap()
        .execute(
            "UPDATE generations SET source_image_paths=?1,source_image_count=1 WHERE id='edit'",
            [input],
        )
        .unwrap();
    let archive = f.archive();
    f.db.set_setting("library_marker", "original after export")
        .unwrap();
    let bootstrap = f.paths.bootstrap.clone();
    #[cfg(unix)]
    let bootstrap = {
        let alias = f._root.0.join("bootstrap-alias");
        std::os::unix::fs::symlink(&bootstrap, &alias).unwrap();
        alias
    };
    let reopen = || {
        StoragePaths::new(
            bootstrap.clone(),
            f.paths.database.clone(),
            f.paths.assets.clone(),
        )
        .unwrap()
    };
    let paths = reopen();
    let destination = restore_archive(&paths, &archive, &f.operation(), &|_, _, _| {}).unwrap();
    paths.activate(&destination).unwrap();
    {
        let active = reopen();
        let restored = Database::open(&active.database).unwrap();
        restored
            .run_library_migrations(Some(&active.assets))
            .unwrap();
        let conn = restored.connection().unwrap();
        let value: String = conn
            .query_row(
                "SELECT source_image_paths FROM generations WHERE id='edit'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let references = serde_json::from_str::<Vec<String>>(&value).unwrap();
        let saved = Path::new(&references[0]);
        assert_eq!(saved.canonicalize().unwrap(), saved);
        let resolved =
            crate::storage::assets::resolve_document_asset(&conn, "asset", &active.assets, "")
                .unwrap()
                .unwrap();
        assert_eq!(Path::new(&resolved), saved);
        assert_eq!(
            std::fs::read(saved).unwrap(),
            std::fs::read(&source).unwrap()
        );
        drop(conn);
        assert!(restored.get_setting("library_marker").unwrap().is_none());
        active.rollback().unwrap();
    }
    let rolled_back = reopen();
    assert!(rolled_back.previous.is_none());
    let db = Database::open(&rolled_back.database).unwrap();
    db.run_library_migrations(Some(&rolled_back.assets))
        .unwrap();
    assert_eq!(
        db.get_setting("library_marker").unwrap().as_deref(),
        Some("original after export")
    );
}

#[test]
fn moving_native_assets_rebases_gallery_recipes_and_unopened_canvas_before_export() {
    let mut f = Fixture::new();
    let source = f.image("assets/images/moved.png", [5, 11, 21, 255]);
    f.add_generation("origin");
    f.add_generation("edit");
    f.add_image("image", "origin", &source, Some(&source));
    let thumb = f.image("assets/images/thumb.png", [3, 7, 12, 255]);
    f.db.connection()
        .unwrap()
        .execute(
            "UPDATE images SET thumbnail_path=?1 WHERE id='image'",
            [thumb.to_str().unwrap()],
        )
        .unwrap();
    let doc = f.paths.assets.join("board.json");
    fs::write(&doc,serde_json::to_vec(&json!({"layers":[{"objects":[{"type":"image","id":"still-closed","image_path":source},{"type":"image","id":"thumbnail-reference","image_path":thumb}]}], "generation_requests":[{"sourceImagePath":source}]})).unwrap()).unwrap();
    {
        let conn = f.db.connection().unwrap();
        conn.execute(
            "UPDATE generations SET source_image_paths=?1 WHERE id='edit'",
            [json!([source]).to_string()],
        )
        .unwrap();
        conn.execute("INSERT INTO canvas_documents(id,project_id,name,document_path) VALUES('doc','default','Unopened board',?1)",[doc.to_string_lossy().as_ref()]).unwrap();
    }
    let moved = f._root.0.join("relocated");
    fs::rename(&f.paths.assets, &moved).unwrap();
    f.paths.assets = moved.clone();
    f.db.run_library_migrations(Some(&moved)).unwrap();
    {
        let conn = f.db.connection().unwrap();
        let canonical = moved.join("images/moved.png").canonicalize().unwrap();
        let (file, thumb): (String, String) = conn
            .query_row(
                "SELECT file_path,thumbnail_path FROM images WHERE id='image'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(Path::new(&file), canonical);
        assert_eq!(
            Path::new(&thumb),
            moved.join("images/thumb.png").canonicalize().unwrap()
        );
        let inputs: String = conn
            .query_row(
                "SELECT source_image_paths FROM generations WHERE id='edit'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(
            serde_json::from_str::<Vec<String>>(&inputs).unwrap(),
            vec![file]
        );
        let usages = crate::canvas_assets::generation_usages(&conn, "origin").unwrap();
        assert!(usages
            .iter()
            .any(|u| u.contains("Unopened board") && u.contains("still-closed")));
        assert!(usages.iter().any(|u| u.contains("thumbnail-reference")));
    }
    let archive = f.archive();
    let root = restore_archive(&f.paths, &archive, &f.operation(), &|_, _, _| {}).unwrap();
    let restored = Database::open(&root.join("library.db")).unwrap();
    let conn = restored.connection().unwrap();
    let doc: String = conn
        .query_row(
            "SELECT document_path FROM canvas_documents WHERE id='doc'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let value: Value = serde_json::from_slice(&fs::read(doc).unwrap()).unwrap();
    assert_eq!(
        value["generation_requests"][0]["sourceImagePath"],
        value["layers"][0]["objects"][0]["image_path"]
    );
    assert!(Path::new(
        value["generation_requests"][0]["sourceImagePath"]
            .as_str()
            .unwrap()
    )
    .is_file());
    assert_eq!(
        conn.query_row("SELECT COUNT(*) FROM former_asset_roots", [], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[cfg(unix)]
#[test]
fn retiring_a_root_symlink_preserves_assets_and_response_logs() {
    let mut f = Fixture::new();
    let real = f.paths.assets.canonicalize().unwrap();
    let alias = f._root.0.join("library-alias");
    std::os::unix::fs::symlink(&real, &alias).unwrap();
    f.db.run_library_migrations(Some(&alias)).unwrap();
    let source = f.image("library-alias/images/source.png", [5, 11, 21, 255]);
    f.add_generation("origin");
    f.add_image("image", "origin", &source, Some(&source));
    let response = alias.join("logs/responses/response.json");
    fs::create_dir_all(response.parent().unwrap()).unwrap();
    fs::write(&response, "{}").unwrap();
    f.db.insert_log(
        "provider",
        "info",
        "response",
        None,
        None,
        response.to_str(),
    )
    .unwrap();
    fs::remove_file(&alias).unwrap();
    f.paths.assets = real.clone();
    f.db.run_library_migrations(Some(&real)).unwrap();
    let archive = f.archive();
    assert!(archive.is_file());
    assert!(f
        .db
        .response_file_exists(real.join("logs/responses/response.json").to_str().unwrap())
        .unwrap());
}

#[test]
fn relocation_into_former_root_preserves_current_asset_paths_on_export() {
    let mut f = Fixture::new();
    let source = f.image("assets/images/source.png", [5, 11, 21, 255]);
    f.add_generation("origin");
    f.add_image("image", "origin", &source, Some(&source));
    let nested = f.paths.assets.join("library");
    fs::create_dir(&nested).unwrap();
    fs::rename(f.paths.assets.join("images"), nested.join("images")).unwrap();
    f.paths.assets = nested;
    f.db.run_library_migrations(Some(&f.paths.assets)).unwrap();
    assert!(f.archive().is_file());
}

#[test]
fn promo_archive_restores_model_camera_refs_and_inputs_under_new_root() {
    use crate::canvas::{documents, model_assets};
    let fixture = Fixture::new();
    let json = br#"{"asset":{"version":"2.0"},"scenes":[{}]}   "#;
    let mut scene = json.to_vec();
    while !scene.len().is_multiple_of(4) {
        scene.push(b' ');
    }
    let mut glb = b"glTF".to_vec();
    for value in [2, (scene.len() + 20) as u32, scene.len() as u32, 0x4e4f534a] {
        glb.extend(value.to_le_bytes());
    }
    glb.extend(scene);
    let original = fixture._root.0.join("chair.glb");
    fs::write(&original, &glb).unwrap();
    let model = model_assets::import(&fixture.db, &fixture.paths.assets, &original).unwrap();
    assert_eq!(
        serde_json::to_value(&model).unwrap()["original_name"],
        "chair.glb"
    );
    fs::remove_file(original).unwrap();
    let image = fixture.image("assets/images/shot.png", [50, 80, 75, 255]);
    fixture.add_generation("capture");
    fixture.add_image("capture-img", "capture", &image, None);
    let doc = documents::create(&fixture.db, &fixture.paths.assets, None, None).unwrap();
    let mut content = serde_json::to_value(
        documents::load(&fixture.db, &fixture.paths.assets, &doc.id)
            .unwrap()
            .content,
    )
    .unwrap();
    let asset = json!({"id":"capture-img","path":image,"width":320,"height":160});
    content["layers"][0]["objects"] = json!([{"type":"rectangle","id":"hero"}]);
    content["promo"] = json!({"schemaVersion":1,"layout":{"roles":{"hero":"hero"},"groups":[],"lockedIds":[]},"activeVariantId":"front","variants":[{"id":"front","label":"Front","slotId":"hero","cameraRevision":"camera-1","source":asset}],"model":{"references":[],"revisions":[],"cameras":[],"features":[],"draft":{"parts":[],"upAxis":"Y","heading":0,"scale":1,"grounded":true,"unit":"relative","source":{"modelAssetId":model.id,"path":model.file_path,"name":model.original_name}}}});
    content["promo"]["variants"][0]["productionDraft"] = json!({
        "mode": "preserve", "brief": "Soft afternoon light", "model":"nano-banana",
        "providerProfileId":"studio", "output":"4:5", "resolution":"2K", "reference":asset
    });
    content["generation_requests"] = json!([{"request_id":"job","promoTarget":{"slotId":"hero","variantId":"front","mode":"concept","width":320,"height":160,"source":asset}}]);
    documents::save(
        &fixture.db,
        &fixture.paths.assets,
        &doc.id,
        serde_json::from_value(content).unwrap(),
        None,
        0,
        &|_| Ok(false),
    )
    .unwrap();
    let usages =
        crate::canvas_assets::generation_usages(&fixture.db.connection().unwrap(), "capture")
            .unwrap();
    assert!(usages.iter().any(|s| s.contains("promo/variants/0/source")));
    let archive = fixture.archive();
    let destination = restore_archive(
        &fixture.paths,
        &archive,
        &fixture.operation(),
        &|_, _, _| {},
    )
    .unwrap();
    let restored = Database::open(&destination.join("library.db")).unwrap();
    let root = destination.join("assets");
    let copy = model_assets::resolve(&restored, &root, model.id).unwrap();
    assert!(Path::new(&copy.file_path).starts_with(&root));
    assert_eq!(fs::read(&copy.file_path).unwrap(), glb);
    let reopened = documents::load(&restored, &root, &doc.id).unwrap();
    assert!(reopened.missing_assets.is_empty());
    let poster = reopened.content.promo.unwrap();
    assert_eq!(poster["model"]["draft"]["source"]["path"], copy.file_path);
    assert_eq!(poster["model"]["draft"]["source"]["name"], "chair.glb");
    assert_eq!(poster["variants"][0]["cameraRevision"], "camera-1");
    let asset_path = poster["variants"][0]["source"]["path"].as_str().unwrap();
    let draft = &poster["variants"][0]["productionDraft"];
    assert_eq!(draft["reference"]["path"], asset_path);
    assert_eq!(draft["reference"]["id"], "capture-img");
    assert_eq!(draft["brief"], "Soft afternoon light");
    assert_eq!(draft["providerProfileId"], "studio");
    assert!(Path::new(asset_path).starts_with(&root));
    assert_eq!(
        reopened.content.generation_requests[0]["promoTarget"]["source"]["path"],
        asset_path
    );
}
