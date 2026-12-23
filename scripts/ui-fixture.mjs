// Local Tauri responses for the production bundle. Only static build assets are served.
export function installFixture({ locale, theme, fontSize, longSettings = false }) {
  localStorage.setItem("i18nextLng", locale);
  localStorage.setItem("astro-theme", theme);
  const stamp = "2026-12-01T09:30:00Z";
  const record = { created_at: stamp, updated_at: stamp, deleted_at: null, archived_at: null, pinned_at: null };
  const longName = "Studio_WinterCollection_".repeat(6);
  const project = { ...record, id: "p", name: longName, conversation_count: 1, image_count: 2 };
  const chat = { ...record, id: "c", project_id: "p", title: longName, generation_count: 1, latest_generation_at: stamp };
  const model = "gpt-image-2.6-flare";
  const generation = {
    ...record, id: "g", conversation_id: "c", prompt: "Silver headphones", engine: model,
    size: "1024x1024", quality: "auto", output_format: "png", status: "completed",
    request_kind: "generate", image_count: 2, source_image_count: 0, source_image_paths: [],
  };
  const images = ["a", "b"].map(id => ({
    id, generation_id: "g", file_path: id, thumbnail_path: id, width: 1024, height: 1024,
  }));
  const generations = [{ generation, images }];
  const canvas = {
    ...record, id: "canvas", revision: 1, name: longName, width: 1024, height: 1024,
    content: {
      version: 2, viewport: { x: 50, y: 30, scale: 0.4 },
      frame: { x: 0, y: 0, width: 1024, height: 1024, aspect: "1:1" },
      layers: [{ id: "layer", name: "Layer", visible: true, locked: false, objects: [] }],
    },
  };
  let callback = 0;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
    transformCallback: () => ++callback,
    unregisterCallback() {},
    convertFileSrc: id => "/fixture/" + id,
    async invoke(cmd, args = {}) {
      switch (cmd) {
        case "plugin:event|listen": return ++callback;
        case "plugin:app|version": return "0.0.0";
        case "get_image_model": return model;
        case "get_font_size": return fontSize;
        case "get_projects": return [project];
        case "get_conversations": return args.projectId === "p" ? [chat] : [];
        case "get_conversation_generations": return generations;
        case "search_generations":
        case "get_favorite_images": return { generations, total: 1, page: 1, page_size: 20 };
        case "get_folders": return [{ ...record, id: "f", name: longName }];
        case "get_image_folders": return ["f"];
        case "get_canvas_document": return canvas;
        case "list_canvas_documents": return location.pathname === "/canvas" ? [canvas] : [];
        case "save_canvas_document": return { ...canvas, content: args.content, revision: ++canvas.revision };
        case "get_prompt_extractions": return [{ ...record, id: "e", image_path: "a", prompt: longName }];
        case "get_trash_settings": return { retention_days: 30 };
        case "get_log_settings": return { enabled: true, retention_days: 7 };
        case "get_runtime_logs": return longSettings
          ? [{ sequence: 1, timestamp: stamp, level: "info", target: longName, message: longName }] : [];
        case "get_llm_configs": return longSettings && location.pathname === "/settings"
          ? [{ id: "llm", name: longName, model: longName, base_url: "https://example.invalid",
              enabled: false, api_key_configured: false, protocol: "openai", capability: "text" }] : [];
        case "get_logs": return { logs: [], total: 0 };
        case "get_model_provider_profiles":
          return { active_provider_id: "default", profiles: [{
            id: "default", name: longName, api_key: "", api_key_configured: true,
            endpoint_settings: { mode: "base_url", base_url: "https://example.invalid", generation_url: "", edit_url: "" },
          }] };
        case "is_update_supported":
        case "can_rollback_library_restore": return false;
        case "check_update": return null;
        default: return [];
      }
    },
  };
}
