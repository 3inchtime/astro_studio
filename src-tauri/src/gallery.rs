use crate::storage::artifacts::{ArtifactColumn, ArtifactKind};
use crate::{db::Database, file_manager};
use rusqlite::{params, Connection};

fn trash_cutoff_timestamp(retention_days: u32) -> String {
    (chrono::Utc::now() - chrono::Duration::days(retention_days as i64))
        .to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

fn permanently_delete_generation_files_and_records(
    fm: &file_manager::FileManager,
    conn: &Connection,
    generation_id: &str,
    automatic: bool,
) -> Result<(), String> {
    let tx = rusqlite::Transaction::new_unchecked(conn, rusqlite::TransactionBehavior::Immediate)
        .map_err(|e| e.to_string())?;
    if automatic {
        crate::canvas_assets::ensure_generation_unreferenced(&tx, generation_id)?;
    }
    let paths = {
        let mut stmt = tx
            .prepare("SELECT file_path, thumbnail_path FROM images WHERE generation_id=?1")
            .map_err(|e| e.to_string())?;
        let files = stmt
            .query_map([generation_id], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
            })
            .map_err(|e| e.to_string())?;
        files
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|e| e.to_string())?
    };
    // Foreign-key cascades remove the image rows together with the generation.
    // Leave every original intact if the database rejects the deletion.
    tx.execute("DELETE FROM generations WHERE id=?1", [generation_id])
        .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    for (file, thumbnail) in paths {
        if let Err(error) = fm.delete_image(&file, thumbnail.as_deref()) {
            log::warn!("Could not clean up deleted generation {generation_id}: {error}");
        }
    }

    Ok(())
}

/// Automatic cleanup is conservative: unreadable references also retain the asset.
pub(crate) fn purge_candidates(conn: &Connection, cutoff: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT id FROM generations WHERE deleted_at IS NOT NULL AND deleted_at <= ?1")
        .map_err(|e| e.to_string())?;
    let ids: Vec<String> = stmt
        .query_map(params![cutoff], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    Ok(ids
        .into_iter()
        .filter(|id| crate::canvas_assets::ensure_generation_unreferenced(conn, id).is_ok())
        .collect())
}

pub(crate) fn purge_trashed_generations(
    app: &tauri::AppHandle,
    db: &Database,
    retention_days: u32,
) -> Result<u64, String> {
    let cutoff = trash_cutoff_timestamp(retention_days);
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let ids = purge_candidates(&conn, &cutoff)?;

    let fm =
        file_manager::FileManager::new(crate::storage::asset_root(app).map_err(|e| e.to_string())?);
    let mut deleted = 0;
    for id in &ids {
        permanently_delete_generation_files_and_records(&fm, &conn, id, true)?;
        deleted += 1;
    }

    Ok(deleted)
}

pub(crate) const GALLERY_ARTIFACTS: &[ArtifactColumn] = &[
    ArtifactColumn::new("images", "id", "file_path", ArtifactKind::File),
    ArtifactColumn::new("images", "id", "thumbnail_path", ArtifactKind::File),
];

#[tauri::command]
pub(crate) fn delete_generation(
    app: tauri::AppHandle,
    db: tauri::State<'_, Database>,
    id: String,
) -> Result<(), String> {
    crate::generation_execution::delete_with_jobs(
        &app,
        db.inner(),
        crate::generation_execution::DeletionScope::Generation(&id),
        |conn| {
            conn.execute(
                "UPDATE generations SET deleted_at=?1 WHERE id=?2 AND deleted_at IS NULL",
                params![crate::current_timestamp(), id],
            )?;
            Ok(())
        },
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn restore_generation(
    db: tauri::State<'_, Database>,
    id: String,
) -> Result<(Option<String>, Option<String>), String> {
    let _library_operation = crate::storage::write_operation::<String>()?;
    log::info!("Restoring generation {}", id);
    let mut conn = db.conn.lock().map_err(|e| e.to_string())?;
    restore_generation_record(&mut conn, &id).map_err(|e| e.to_string())
}

fn restore_generation_record(
    conn: &mut Connection,
    id: &str,
) -> rusqlite::Result<(Option<String>, Option<String>)> {
    let tx = conn.transaction()?;
    let (conversation, project_name, title) = tx.query_row(
        "SELECT c.id, CASE WHEN p.id != 'default' THEN p.name END, c.title
         FROM generations g LEFT JOIN conversations c ON c.id=g.conversation_id
         LEFT JOIN projects p ON p.id=c.project_id WHERE g.id=?1",
        [id],
        |row| {
            Ok((
                row.get::<_, Option<String>>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
            ))
        },
    )?;
    tx.execute("UPDATE generations SET deleted_at=NULL WHERE id=?1", [id])?;
    if let Some(conversation) = conversation {
        tx.execute(
            "UPDATE conversations SET deleted_at=NULL, archived_at=NULL, updated_at=?1 WHERE id=?2",
            params![crate::current_timestamp(), conversation],
        )?;
    }
    tx.commit()?;
    Ok((project_name, title))
}

#[tauri::command]
pub(crate) fn permanently_delete_generation(
    app: tauri::AppHandle,
    db: tauri::State<'_, Database>,
    id: String,
) -> Result<(), String> {
    let _library_operation = crate::storage::write_operation::<String>()?;
    log::info!("Permanently deleting generation {}", id);
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let fm = file_manager::FileManager::new(
        crate::storage::asset_root(&app).map_err(|e| e.to_string())?,
    );
    permanently_delete_generation_files_and_records(&fm, &conn, &id, false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn restore_reports_the_destination_and_makes_conversation_visible() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE projects(id TEXT, name TEXT);
            CREATE TABLE conversations(id TEXT, project_id TEXT, title TEXT, deleted_at TEXT, archived_at TEXT, updated_at TEXT);
            CREATE TABLE generations(id TEXT, conversation_id TEXT, deleted_at TEXT);
            INSERT INTO projects VALUES('p','Campaign');
            INSERT INTO conversations VALUES('c','p','Night scene','yesterday','yesterday','yesterday');
            INSERT INTO generations VALUES('g','c','yesterday'), ('legacy',NULL,'yesterday');").unwrap();
        assert_eq!(
            restore_generation_record(&mut conn, "g").unwrap(),
            (Some("Campaign".into()), Some("Night scene".into()))
        );
        assert_eq!(
            restore_generation_record(&mut conn, "legacy").unwrap(),
            (None, None)
        );
        assert!(conn.query_row("SELECT c.deleted_at IS NULL AND c.archived_at IS NULL AND g.deleted_at IS NULL FROM conversations c JOIN generations g ON g.conversation_id=c.id", [], |row| row.get::<_, bool>(0)).unwrap());
    }

    #[test]
    fn confirmed_deletion_removes_a_referenced_image_and_thumbnail() {
        let root = std::env::temp_dir().join(format!("astro-trash-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(root.join("images")).unwrap();
        fs::create_dir_all(root.join("thumbnails")).unwrap();
        let image = root.join("images/result.png");
        let thumbnail = root.join("thumbnails/result.png");
        fs::write(&image, b"image").unwrap();
        fs::write(&thumbnail, b"thumbnail").unwrap();
        let db = Database::open(&root.join("library.db")).unwrap();
        db.run_migrations().unwrap();
        let conn = db.conn.lock().unwrap();
        conn.execute("INSERT INTO generations(id,prompt,engine,status,deleted_at) VALUES('item','test','test','completed','2000')", []).unwrap();
        conn.execute("INSERT INTO images(id,generation_id,file_path,thumbnail_path) VALUES('image','item',?1,?2)", params![image.to_str().unwrap(), thumbnail.to_str().unwrap()]).unwrap();
        let document = root.join("canvas.json");
        fs::write(
            &document,
            r#"{"layers":[{"objects":[{"id":"obj","asset_id":"image"}]}]}"#,
        )
        .unwrap();
        conn.execute("INSERT INTO canvas_documents(id,project_id,name,document_path) VALUES('canvas','default','Test',?1)", [document.to_str().unwrap()]).unwrap();
        assert!(crate::canvas_assets::ensure_generation_unreferenced(&conn, "item").is_err());
        let fm = file_manager::FileManager::new(root.clone());
        permanently_delete_generation_files_and_records(&fm, &conn, "item", false).unwrap();
        assert_eq!(
            conn.query_row(
                "SELECT count(*) FROM generations WHERE id='item'",
                [],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            0
        );
        assert!(!image.exists() && !thumbnail.exists());
        assert!(document.exists());
        drop(conn);
        drop(db);
        fs::remove_dir_all(root).unwrap();
    }
}
