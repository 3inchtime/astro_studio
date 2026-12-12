use crate::models::*;
use rusqlite::{params_from_iter, types::Value, Connection};
use std::collections::HashMap;

pub(crate) fn row_to_generation(row: &rusqlite::Row) -> rusqlite::Result<Generation> {
    let source_image_paths: String = row.get("source_image_paths")?;
    let parsed_source_image_paths = serde_json::from_str(&source_image_paths).unwrap_or_default();

    Ok(Generation {
        id: row.get("id")?,
        prompt: row.get("prompt")?,
        engine: row.get("engine")?,
        request_kind: row.get("request_kind")?,
        size: row.get("size")?,
        quality: row.get("quality")?,
        background: row.get("background")?,
        output_format: row.get("output_format")?,
        output_compression: row.get("output_compression")?,
        moderation: row.get("moderation")?,
        input_fidelity: row.get("input_fidelity")?,
        image_count: row.get("image_count")?,
        source_image_count: row.get("source_image_count")?,
        source_image_paths: parsed_source_image_paths,
        request_metadata: row.get("request_metadata")?,
        status: row.get("status")?,
        error_message: row.get("error_message")?,
        created_at: row.get("created_at")?,
        deleted_at: row.get("deleted_at")?,
    })
}

fn generation_filters_to_sql(
    only_deleted: bool,
    query: Option<&str>,
    filters: Option<&GenerationSearchFilters>,
    project_id: Option<&str>,
) -> (String, Vec<Value>) {
    let mut clauses = vec![if only_deleted {
        "g.deleted_at IS NOT NULL"
    } else {
        "g.deleted_at IS NULL"
    }];
    let mut params = Vec::new();
    if let Some(query) = query.map(str::trim).filter(|value| !value.is_empty()) {
        clauses.push("g.prompt LIKE ?");
        params.push(Value::Text(format!("%{query}%")));
    }
    for (value, clause) in [
        (project_id, "EXISTS (SELECT 1 FROM conversations c WHERE c.id = g.conversation_id AND COALESCE(c.project_id, 'default') = ?)"),
        (filters.and_then(|f| f.model.as_deref()), "g.engine = ?"),
        (filters.and_then(|f| f.created_from.as_deref()), "date(g.created_at) >= date(?)"),
        (filters.and_then(|f| f.created_to.as_deref()), "date(g.created_at) <= date(?)"),
    ] {
        if let Some(value) = value.map(str::trim).filter(|value| !value.is_empty()) {
            clauses.push(clause);
            params.push(Value::Text(value.into()));
        }
    }
    (format!("WHERE {}", clauses.join(" AND ")), params)
}

pub(crate) fn row_to_image(row: &rusqlite::Row) -> rusqlite::Result<GeneratedImage> {
    Ok(GeneratedImage {
        variant_number: None,
        id: row.get("id")?,
        generation_id: row.get("generation_id")?,
        file_path: row.get("file_path")?,
        thumbnail_path: row
            .get::<_, Option<String>>("thumbnail_path")?
            .unwrap_or_default(),
        width: row.get("width")?,
        height: row.get("height")?,
        file_size: row.get("file_size")?,
    })
}

pub(crate) fn generation_results_with_images(
    conn: &Connection,
    generations: Vec<Generation>,
) -> rusqlite::Result<Vec<GenerationResult>> {
    let mut image_map = images_for_generations(conn, &generations)?;
    Ok(generations
        .into_iter()
        .map(|generation| {
            let images = image_map.remove(&generation.id).unwrap_or_default();
            GenerationResult {
                generation,
                images,
                active_job_id: None,
                active_job_stage: None,
            }
        })
        .collect())
}

fn images_for_generations(
    conn: &Connection,
    generations: &[Generation],
) -> rusqlite::Result<HashMap<String, Vec<GeneratedImage>>> {
    let mut image_map: HashMap<String, Vec<GeneratedImage>> = HashMap::new();

    if generations.is_empty() {
        return Ok(image_map);
    }

    let placeholders = (1..=generations.len())
        .map(|index| format!("?{index}"))
        .collect::<Vec<_>>()
        .join(",");
    let sql = format!(
        "WITH ranked AS (
           SELECT i.id, i.generation_id, ROW_NUMBER() OVER (PARTITION BY g.prompt ORDER BY i.rowid) AS variant_number
           FROM images i JOIN generations g ON g.id=i.generation_id
           WHERE g.prompt IN (SELECT prompt FROM generations WHERE id IN ({placeholders}))
         )
         SELECT i.*, r.variant_number FROM ranked r JOIN images i ON i.id=r.id
         WHERE r.generation_id IN ({placeholders}) ORDER BY i.created_at ASC, i.rowid ASC"
    );
    let ids = generations.iter().map(|generation| &generation.id);
    let mut stmt = conn.prepare(&sql)?;
    let images = stmt.query_map(params_from_iter(ids), |row| {
        let mut image = row_to_image(row)?;
        image.variant_number = Some(row.get("variant_number")?);
        Ok(image)
    })?;

    for image in images {
        let img = image?;
        image_map
            .entry(img.generation_id.clone())
            .or_default()
            .push(img);
    }

    Ok(image_map)
}

pub(crate) fn search_generations(
    conn: &rusqlite::Connection,
    query: Option<String>,
    page: Option<i32>,
    only_deleted: Option<bool>,
    filters: Option<GenerationSearchFilters>,
    project_id: Option<String>,
) -> Result<SearchResult, String> {
    let (where_sql, params) = generation_filters_to_sql(
        only_deleted.unwrap_or(false),
        query.as_deref(),
        filters.as_ref(),
        project_id.as_deref(),
    );
    generation_page(
        conn,
        &format!("FROM generations g {where_sql}"),
        params,
        "g.created_at",
        page,
    )
    .map_err(|e| e.to_string())
}

fn generation_page(
    conn: &Connection,
    from: &str,
    mut params: Vec<Value>,
    order: &'static str,
    page: Option<i32>,
) -> rusqlite::Result<SearchResult> {
    let page = page.unwrap_or(1).max(1);
    let page_size = DEFAULT_PAGE_SIZE;
    let offset = i64::from(page - 1) * i64::from(page_size);
    let total = conn.query_row(
        &format!("SELECT COUNT(*) {from}"),
        params_from_iter(&params),
        |row| row.get(0),
    )?;
    params.extend([Value::from(page_size), Value::from(offset)]);
    let mut stmt = conn.prepare(&format!(
        "SELECT g.* {from} ORDER BY {order} DESC, g.rowid DESC LIMIT ? OFFSET ?"
    ))?;
    let generations = stmt
        .query_map(params_from_iter(params), row_to_generation)?
        .collect::<rusqlite::Result<_>>()?;
    Ok(SearchResult {
        generations: generation_results_with_images(conn, generations)?,
        total,
        page,
        page_size,
    })
}

pub(crate) fn create_folder(conn: &rusqlite::Connection, name: String) -> Result<Folder, String> {
    super::IMAGE_FOLDERS
        .create(conn, name)
        .map_err(|e| e.to_string())
}

pub(crate) fn rename_folder(
    conn: &rusqlite::Connection,
    id: String,
    name: String,
) -> Result<(), String> {
    if id == "default" {
        return Err("默认收藏文件夹不可重命名".to_string());
    }

    super::IMAGE_FOLDERS
        .rename(conn, &id, &name)
        .map_err(|e| e.to_string())
}

pub(crate) fn delete_folder(conn: &rusqlite::Connection, id: String) -> Result<(), String> {
    if id == "default" {
        return Err("默认收藏文件夹不可删除".to_string());
    }

    super::IMAGE_FOLDERS
        .delete(conn, &id)
        .map_err(|e| e.to_string())
}

pub(crate) fn get_folders(conn: &rusqlite::Connection) -> Result<Vec<Folder>, String> {
    super::IMAGE_FOLDERS.list(conn).map_err(|e| e.to_string())
}

pub(crate) fn add_image_to_folders(
    conn: &rusqlite::Connection,
    image_id: String,
    folder_ids: Vec<String>,
) -> Result<(), String> {
    super::IMAGE_FOLDERS
        .add(conn, &image_id, &folder_ids)
        .map_err(|e| e.to_string())
}

pub(crate) fn remove_image_from_folders(
    conn: &rusqlite::Connection,
    image_id: String,
    folder_ids: Vec<String>,
) -> Result<(), String> {
    super::IMAGE_FOLDERS
        .remove(conn, &image_id, &folder_ids)
        .map_err(|e| e.to_string())
}

pub(crate) fn get_image_folders(
    conn: &rusqlite::Connection,
    image_id: String,
) -> Result<Vec<String>, String> {
    super::IMAGE_FOLDERS
        .containing(conn, &image_id)
        .map_err(|e| e.to_string())
}

pub(crate) fn get_favorite_images(
    conn: &rusqlite::Connection,
    folder_id: Option<String>,
    query: Option<String>,
    page: Option<i32>,
) -> Result<SearchResult, String> {
    let (where_sql, mut params) = generation_filters_to_sql(false, query.as_deref(), None, None);
    let (scope, order) = if let Some(id) = folder_id {
        params.insert(0, Value::Text(id));
        ("WHERE fi.folder_id = ?", "favorites.last_added")
    } else {
        ("", "g.created_at")
    };
    let from = format!(
        "FROM generations g JOIN (
           SELECT i.generation_id, MAX(fi.added_at) AS last_added
           FROM folder_images fi JOIN images i ON i.id = fi.image_id
           {scope} GROUP BY i.generation_id
         ) favorites ON favorites.generation_id = g.id {where_sql}"
    );
    generation_page(conn, &from, params, order, page).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn library() -> crate::db::Database {
        let db = crate::db::Database::open(std::path::Path::new(":memory:")).unwrap();
        db.run_migrations().unwrap();
        db
    }

    #[test]
    fn search_reports_unreadable_generations_and_images_instead_of_dropping_rows() {
        let db = library();
        let conn = db.conn.lock().unwrap();
        let search = || search_generations(&conn, None, None, None, None, None);
        conn.execute_batch("INSERT INTO generations(id,prompt) VALUES('g',X'ff');")
            .unwrap();
        assert!(search().is_err());
        conn.execute_batch(
            "UPDATE generations SET prompt = 'Landscape';
            INSERT INTO images(id,generation_id,file_path) VALUES('i','g',X'ff');",
        )
        .unwrap();
        assert!(search().is_err());
    }

    #[test]
    fn pages_have_stable_ties_and_clamp_invalid_page_numbers() {
        let db = library();
        let conn = db.conn.lock().unwrap();
        for i in 0..=DEFAULT_PAGE_SIZE {
            conn.execute(
                "INSERT INTO generations(id,prompt,created_at) VALUES(?1,'Sky','2026-05-04')",
                [i.to_string()],
            )
            .unwrap();
        }
        let page =
            |n| search_generations(&conn, Some(" Sky ".into()), Some(n), None, None, None).unwrap();
        let first = page(-1);
        assert_eq!(first.page, 1);
        assert_eq!(first.total, DEFAULT_PAGE_SIZE + 1);
        assert_eq!(
            first.generations[0].generation.id,
            DEFAULT_PAGE_SIZE.to_string()
        );
        let second = page(2);
        assert_eq!(second.generations.len(), 1);
        assert_eq!(second.generations[0].generation.id, "0");
    }

    #[test]
    fn favorite_groups_use_latest_matching_membership_and_ignore_deleted_items() {
        let db = library();
        let conn = db.conn.lock().unwrap();
        conn.execute_batch("INSERT INTO generations(id,prompt) VALUES('g','Sky'),('h','Skyline'),('t','Sky');
            UPDATE generations SET deleted_at = '2026-05-03' WHERE id = 't';
            INSERT INTO folders(id,name) VALUES('other','Other');
            INSERT INTO images(id,generation_id,file_path) VALUES('a','g','1'),('b','g','2'),('c','h','3'),('d','t','4');
            INSERT INTO folder_images(folder_id,image_id,added_at) VALUES
              ('default','a','2026-05-01'),('default','c','2026-05-02'),('default','b','2026-05-03'),
              ('other','c','2026-05-04'),('default','d','2026-05-05');").unwrap();
        let favorites =
            |folder| get_favorite_images(&conn, folder, Some(" Sky ".into()), Some(0)).unwrap();
        let result = favorites(Some("default".into()));
        assert_eq!((result.page, result.total), (1, 2));
        assert_eq!(result.generations[0].generation.id, "g");
        assert_eq!(result.generations[0].images.len(), 2);
        assert_eq!(result.generations[0].images[0].file_path, "1");
        assert!(result.generations[0].images[0].thumbnail_path.is_empty());
        assert_eq!(favorites(None).total, 2);
        assert_eq!(favorites(Some("other".into())).total, 1);
    }

    #[test]
    fn variant_numbers_survive_query_order_and_filter_changes() {
        let db = library();
        let conn = db.conn.lock().unwrap();
        conn.execute_batch("INSERT INTO generations(id,prompt,engine) VALUES('first','Night sky','engine-a'),('other','Still life','engine-a'),('last','Night sky','engine-b');
           INSERT INTO images(id,generation_id,file_path,thumbnail_path) VALUES('img1','first','1','1'),('img2','other','2','2'),('img3','last','3','3'),('img4','last','4','4');").unwrap();
        let all = search_generations(&conn, None, None, None, None, None).unwrap();
        let mut reverse = all
            .generations
            .into_iter()
            .map(|row| row.generation)
            .collect::<Vec<_>>();
        reverse.reverse();
        let reordered = generation_results_with_images(&conn, reverse).unwrap();
        let numbers = |row: &GenerationResult| {
            row.images
                .iter()
                .map(|image| image.variant_number.unwrap())
                .collect::<Vec<_>>()
        };
        assert_eq!(
            numbers(
                reordered
                    .iter()
                    .find(|r| r.generation.id == "other")
                    .unwrap()
            ),
            vec![1]
        );
        assert_eq!(
            numbers(
                reordered
                    .iter()
                    .find(|r| r.generation.id == "last")
                    .unwrap()
            ),
            vec![2, 3]
        );
        let filtered = search_generations(
            &conn,
            Some("Night".into()),
            None,
            None,
            Some(GenerationSearchFilters {
                model: Some("engine-b".into()),
                ..Default::default()
            }),
            None,
        )
        .unwrap();
        assert_eq!(filtered.generations.len(), 1);
        assert_eq!(numbers(&filtered.generations[0]), vec![2, 3]);
    }

    #[test]
    fn generation_filters_to_sql_adds_project_scope_clause() {
        let (sql, params) = generation_filters_to_sql(
            false,
            Some("sunrise"),
            Some(&GenerationSearchFilters {
                model: Some("gpt-image-2".into()),
                created_from: Some("2026-05-01".into()),
                created_to: None,
            }),
            Some("project-1"),
        );

        assert!(sql.contains("EXISTS (SELECT 1 FROM conversations c"));
        assert!(sql.contains("COALESCE(c.project_id, 'default')"));
        assert_eq!(params.len(), 4);
    }
}
