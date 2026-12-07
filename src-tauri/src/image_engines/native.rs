//! JSON protocols that resemble Images API responses but have distinct request contracts.
use crate::api_gateway::PreparedEditImage;
use crate::model_catalog::ImageModelSpec;
use crate::models::*;
use serde_json::{json, Value};

pub(crate) fn build_request(
    model: ImageModelSpec<'_>,
    prompt: &str,
    sources: &[PreparedEditImage],
    options: &GptImageRequestOptions,
) -> Value {
    let model = model.provider_model_id;
    let mut input = vec![json!({"type": "text", "text": prompt})];
    input.extend(sources.iter().map(|image| json!({"type":"image", "mime_type": image.mime_type(), "data": base64::Engine::encode(&base64::engine::general_purpose::STANDARD, image.bytes())})));
    let mut format =
        json!({"type":"image", "mime_type": format!("image/{}", options.output_format)});
    if let Some(ratio) = &options.aspect_ratio {
        format["aspect_ratio"] = json!(ratio);
    }
    if let Some(resolution) = &options.resolution {
        format["image_size"] = json!(resolution);
    }
    json!({"model":model, "input":input, "response_format":format, "store":false})
}

/// Interactions returns raw model_output steps; SDK output_image is a convenience getter.
pub(crate) fn parse_interaction_images(
    response: &Value,
    is_cancelled: &(dyn Fn() -> bool + Send + Sync),
) -> Result<Vec<Vec<u8>>, String> {
    if response
        .get("status")
        .and_then(Value::as_str)
        .is_some_and(|status| status != "completed")
    {
        return Err("Image interaction did not complete".to_string());
    }
    let mut images = Vec::new();
    if let Some(steps) = response.get("steps").and_then(Value::as_array) {
        for step in steps {
            if step.get("type").and_then(Value::as_str) != Some("model_output") {
                continue;
            }
            if let Some(content) = step.get("content").and_then(Value::as_array) {
                for part in content {
                    if is_cancelled() {
                        return Err("Image response decoding was cancelled".to_string());
                    }
                    if part.get("type").and_then(Value::as_str) != Some("image")
                        || part.get("is_thought").and_then(Value::as_bool) == Some(true)
                    {
                        continue;
                    }
                    if let Some(data) = part.get("data").and_then(Value::as_str) {
                        let bytes = base64::Engine::decode(
                            &base64::engine::general_purpose::STANDARD,
                            data,
                        )
                        .map_err(|_| "Invalid image data".to_string())?;
                        images.push(bytes);
                    }
                }
            }
        }
    }
    if images.is_empty() {
        return Err("Image interaction did not include an image".to_string());
    }
    Ok(images)
}
