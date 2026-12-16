use super::*;
use crate::credentials::LocalCredentialStore;
use std::{fs, sync::Arc};

fn library(root: &Path) -> Database {
    let db = Database::open_with_vault(
        &root.join("library.db"),
        Arc::new(LocalCredentialStore::new(root.join("private"))),
    )
    .unwrap();
    db.run_migrations().unwrap();
    db
}

const MODEL: &str = "gemini-nano-banana-3";
fn sample(db: &Database) {
    providers::save_image_model(db, MODEL.into()).unwrap();
    providers::save_model_api_key_value(db, "gpt-image-2", "test-openai-key").unwrap();
    let mut state = providers::read_model_provider_profiles_state(db, MODEL).unwrap();
    let mut custom = state.profiles[0].clone();
    custom.id = "second".into();
    custom.name = "图像服务".into();
    custom.api_key = "test-image-key".into();
    custom.endpoint_settings.mode = ENDPOINT_MODE_FULL_URL.into();
    custom.endpoint_settings.generation_url = "https://images.example.test/generate".into();
    state.active_provider_id.clone_from(&custom.id);
    state.profiles.push(custom);
    providers::save_model_provider_profiles_state(db, MODEL, state).unwrap();
    let service = LlmConfig {
        id: "vision".into(),
        name: "设计".into(),
        model: "deepseek-v4-pro".into(),
        protocol: "openai".into(),
        base_url: "https://text.example.test/v1".into(),
        api_key: "test-text-key".into(),
        capability: "multimodal".into(),
        enabled: true,
    };
    config::validate_and_store_llm_configs(db, vec![service]).unwrap();
    for role in [Role::Layout, Role::Modeling] {
        role.save(db, Some("vision")).unwrap();
    }
    effort::preference(db, "vision", "deepseek-v4-pro", Some(Effort::High)).unwrap();
    db.set_setting("unrelated", "do-not-export").unwrap();
}

#[test]
fn plaintext_file_works_in_an_independent_vault_after_restart_and_reexport() {
    let temp = storage::temporary(&std::env::temp_dir(), "model-transfer").unwrap();
    let source = library(&temp.0.join("source"));
    sample(&source);
    let path = temp.0.join("transfer.json");
    let preview = Bundle::collect(&source, true)
        .unwrap()
        .write(&path)
        .unwrap();
    assert_eq!(
        (preview.providers, preview.services, preview.keys),
        (3, 1, 3)
    );
    assert!(preview.origins.contains("https://images.example.test"));
    assert!(!serde_json::to_string(&preview)
        .unwrap()
        .contains("test-image-key"));
    let raw = fs::read_to_string(&path).unwrap();
    assert!(raw.contains("test-image-key") && raw.contains("test-text-key"));
    for marker in ["vault:v1:", "credential_ref", "do-not-export"] {
        assert!(!raw.contains(marker));
    }
    let target = temp.0.join("recipient");
    let db = library(&target);
    for _ in 0..2 {
        let (_, bundle) = Bundle::read(&path).unwrap();
        assert_eq!(bundle.apply(&db).unwrap(), MODEL);
    }
    drop(db);
    let db = library(&target);
    assert_eq!(providers::current_image_model(&db).unwrap(), MODEL);
    assert_eq!(
        providers::resolve_profile(&db, MODEL, None)
            .unwrap()
            .api_key,
        "test-image-key"
    );
    assert_eq!(
        providers::read_model_api_key(&db, "gpt-image-2")
            .unwrap()
            .as_deref(),
        Some("test-openai-key")
    );
    assert_eq!(
        providers::read_model_provider_profiles_state(&db, MODEL)
            .unwrap()
            .profiles
            .len(),
        2
    );
    assert_eq!(config::read_llm_configs(&db).unwrap().len(), 1);
    for role in [Role::Layout, Role::Modeling] {
        let service = role.request_config(&db, true, None).unwrap();
        assert_eq!(service.api_key, "test-text-key");
        assert_eq!(effort::for_config(&db, &service).unwrap(), Effort::High);
    }
    assert!(!db
        .get_setting(SETTING_LLM_CONFIGS)
        .unwrap()
        .unwrap()
        .contains("test-text-key"));
    assert_ne!(
        source.get_setting(SETTING_LLM_CONFIGS).unwrap(),
        db.get_setting(SETTING_LLM_CONFIGS).unwrap()
    );
    let second = temp.0.join("again.json");
    Bundle::collect(&db, true).unwrap().write(&second).unwrap();
    assert_eq!(raw, fs::read_to_string(second).unwrap());
}

#[test]
fn keyless_import_preserves_existing_keys_without_assigning_them_to_new_endpoints() {
    let temp = storage::temporary(&std::env::temp_dir(), "keyless").unwrap();
    let db = library(&temp.0);
    sample(&db);
    let path = temp.0.join("share.json");
    let mut export = Bundle::collect(&db, false).unwrap();
    export.services[0].config.base_url = "https://other.example.test".into();
    export
        .images
        .iter_mut()
        .find(|g| g.model == "gpt-image-2")
        .unwrap()
        .providers
        .profiles[0]
        .endpoint_settings
        .base_url = "https://other.example.test".into();
    assert_eq!(export.write(&path).unwrap().keys, 0);
    let raw = fs::read_to_string(&path).unwrap();
    for marker in [
        "test-openai-key",
        "test-image-key",
        "test-text-key",
        "vault:v1:",
    ] {
        assert!(!raw.contains(marker));
    }
    for _ in 0..2 {
        Bundle::read(&path).unwrap().1.apply(&db).unwrap();
    }
    assert_eq!(
        providers::resolve_profile(&db, "gpt-image-2", Some("default"))
            .unwrap()
            .api_key,
        "test-openai-key"
    );
    assert!(providers::resolve_profile(&db, "gpt-image-2", None)
        .unwrap()
        .api_key
        .is_empty());
    assert_eq!(config::read_llm_configs(&db).unwrap().len(), 2);
    assert!(Role::Layout
        .request_config(&db, false, None)
        .unwrap()
        .api_key
        .is_empty());
    assert_eq!(
        config::read_llm_configs(&db).unwrap()[0].api_key,
        "test-text-key"
    );
}

#[test]
fn invalid_input_never_reaches_import_and_failed_commit_publishes_nothing() {
    let temp = storage::temporary(&std::env::temp_dir(), "failure").unwrap();
    let db = library(&temp.0);
    let path = temp.0.join("share.json");
    assert!(matches!(
        Bundle::collect(&db, true).unwrap().write(&path),
        Err("empty")
    ));
    sample(&db);
    let bundle = Bundle::collect(&db, true).unwrap();
    let valid = serde_json::to_value(&bundle).unwrap();
    for (pointer, value) in [
        ("/version", "9"),
        ("/image_model", "unknown"),
        ("/layout", "unknown"),
        ("/images/0/providers/active_provider_id", "unknown"),
        ("/services/0/config/base_url", "file:///etc"),
        ("/services/0/config/protocol", "unknown"),
        ("/images/0/providers/profiles/1/id", "default"),
    ] {
        let mut invalid = valid.clone();
        *invalid.pointer_mut(pointer).unwrap() = value.into();
        fs::write(&path, invalid.to_string()).unwrap();
        assert!(Bundle::read(&path).is_err());
    }
    fs::write(&path, vec![0; MAX_BYTES as usize + 1]).unwrap();
    assert!(matches!(Bundle::read(&path), Err("large")));
    let target = library(&temp.0.join("target"));
    target
        .set_setting(SETTING_IMAGE_MODEL, "gpt-image-2")
        .unwrap();
    target.connection().unwrap().execute_batch("CREATE TRIGGER reject_service BEFORE INSERT ON settings WHEN NEW.key = 'llm_configs' BEGIN SELECT RAISE(FAIL, 'test error'); END;").unwrap();
    assert_eq!(bundle.apply(&target), Err("write"));
    assert_eq!(
        providers::current_image_model(&target).unwrap(),
        "gpt-image-2"
    );
    assert!(providers::read_model_api_key(&target, MODEL)
        .unwrap()
        .is_none());
    assert!(config::read_llm_configs(&target).unwrap().is_empty());
    assert!(target
        .get_setting("credential_pending_deletes")
        .unwrap()
        .is_none());
}

#[tokio::test]
async fn recipient_can_call_the_imported_service_without_reentering_a_key() {
    use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let server = tokio::spawn(async move {
        let (stream, _) = listener.accept().await.unwrap();
        let mut stream = BufReader::new(stream);
        let mut headers = String::new();
        while !headers.ends_with("\r\n\r\n") {
            assert!(stream.read_line(&mut headers).await.unwrap() > 0);
        }
        assert!(headers.starts_with("POST /v1/chat/completions "));
        assert!(headers
            .to_lowercase()
            .contains("authorization: bearer test-text-key\r\n"));
        let len = headers
            .to_lowercase()
            .lines()
            .find_map(|s| {
                s.strip_prefix("content-length: ")
                    .and_then(|n| n.parse::<usize>().ok())
            })
            .unwrap();
        let mut body = vec![0; len];
        stream.read_exact(&mut body).await.unwrap();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&body).unwrap()["model"],
            "deepseek-v4-pro"
        );
        let reply = r#"{"choices":[{"message":{"content":"ok"}}]}"#;
        stream
            .write_all(
                format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                    reply.len()
                )
                .as_bytes(),
            )
            .await
            .unwrap();
    });
    let temp = storage::temporary(&std::env::temp_dir(), "call").unwrap();
    let db = library(&temp.0.join("source"));
    sample(&db);
    let mut configs = config::read_llm_configs(&db).unwrap();
    configs[0].base_url = url;
    config::validate_and_store_llm_configs(&db, configs).unwrap();
    let path = temp.0.join("shared.json");
    Bundle::collect(&db, true).unwrap().write(&path).unwrap();
    let target = library(&temp.0.join("recipient"));
    Bundle::read(&path).unwrap().1.apply(&target).unwrap();
    let service = Role::Modeling.request_config(&target, false, None).unwrap();
    let client = llm::create_client_with_timeout(&service, 5).unwrap();
    assert_eq!(client.chat("test", "ping").await.unwrap(), "ok");
    server.await.unwrap();
}
