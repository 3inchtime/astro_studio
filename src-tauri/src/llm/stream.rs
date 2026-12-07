//! Incremental public answer text for the modeling console.
use super::{api_error, network_error};
use crate::error::AppError;
use reqwest::{RequestBuilder, Response};
use serde_json::Value;

pub type Output<'a> = &'a (dyn Fn(&str) + Send + Sync);
const LIMIT: usize = 1024 * 1024;

fn oversized() -> AppError {
    AppError::Validation {
        message: "Poster proposal exceeds the supported size".into(),
    }
}

#[derive(Default)]
struct Events {
    line: Vec<u8>,
    data: String,
    answer: String,
}

impl Events {
    fn dispatch(&mut self, emit: Output<'_>) -> Result<bool, AppError> {
        let data = std::mem::take(&mut self.data);
        if data.is_empty() {
            return Ok(false);
        }
        if data.trim() == "[DONE]" {
            return Ok(true);
        }
        let event: Value = serde_json::from_str(&data).map_err(|_| api_error("", 200))?;
        if event.get("error").is_some() || event["type"] == "error" {
            return Err(api_error("", 200));
        }
        if event["type"] == "message_stop" {
            return Ok(true);
        }
        let delta = event
            .pointer("/choices/0/delta/content")
            .and_then(Value::as_str)
            .or_else(|| {
                (event["type"] == "content_block_delta" && event["delta"]["type"] == "text_delta")
                    .then(|| event["delta"]["text"].as_str())
                    .flatten()
            })
            .or_else(|| {
                (event["type"] == "content_block_start" && event["content_block"]["type"] == "text")
                    .then(|| event["content_block"]["text"].as_str())
                    .flatten()
            });
        if let Some(delta) = delta.filter(|s| !s.is_empty()) {
            if self.answer.len() + delta.len() > LIMIT {
                return Err(oversized());
            }
            self.answer.push_str(delta);
            emit(delta);
        }
        Ok(false)
    }

    fn feed(&mut self, bytes: &[u8], emit: Output<'_>) -> Result<bool, AppError> {
        for segment in bytes.split_inclusive(|b| *b == b'\n') {
            if self.line.len() + segment.len() > LIMIT {
                return Err(oversized());
            }
            self.line.extend_from_slice(segment);
            if !self.line.ends_with(b"\n") {
                continue;
            }
            let line = std::str::from_utf8(&self.line)
                .map_err(|_| api_error("", 200))?
                .trim_end_matches(['\n', '\r']);
            if line.is_empty() {
                if self.dispatch(emit)? {
                    return Ok(true);
                }
            } else if let Some(data) = line.strip_prefix("data:") {
                if self.data.len() + data.len() + 1 > LIMIT {
                    return Err(oversized());
                }
                self.data.push_str(data.strip_prefix(' ').unwrap_or(data));
                self.data.push('\n');
            }
            self.line.clear();
        }
        Ok(false)
    }
}

async fn read(mut response: Response, url: &str, emit: Output<'_>) -> Result<String, AppError> {
    let sse = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.to_ascii_lowercase().contains("text/event-stream"));
    let mut events = Events::default();
    let mut json = Vec::new();
    while let Some(bytes) = response.chunk().await.map_err(|e| network_error(url, &e))? {
        if sse {
            if events.feed(&bytes, emit)? {
                return Ok(events.answer);
            }
        } else {
            if json.len() + bytes.len() > LIMIT * 2 {
                return Err(oversized());
            }
            json.extend_from_slice(&bytes);
        }
    }
    if sse {
        events.feed(b"\n\n", emit)?;
        return Ok(events.answer);
    }
    // Some compatible servers return a single JSON answer even when asked to stream.
    let value: Value = serde_json::from_slice(&json).map_err(|_| api_error(url, 200))?;
    let text = value
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .map(str::to_owned)
        .or_else(|| {
            value["content"].as_array().map(|blocks| {
                blocks
                    .iter()
                    .filter(|b| b["type"] == "text")
                    .filter_map(|b| b["text"].as_str())
                    .collect::<String>()
            })
        })
        .ok_or_else(|| api_error(url, 200))?;
    if text.len() > LIMIT {
        return Err(oversized());
    }
    emit(&text);
    Ok(text)
}

pub(super) async fn request(
    request: RequestBuilder,
    url: &str,
    mut body: Value,
    emit: Output<'_>,
) -> Result<String, AppError> {
    body["stream"] = true.into();
    for attempt in 0..2 {
        let response = request
            .try_clone()
            .ok_or_else(|| api_error(url, 400))?
            .json(&body)
            .send()
            .await;
        match response {
            Ok(r) if r.status().is_success() => return read(r, url, emit).await,
            Ok(r) if attempt != 0 || !r.status().is_server_error() => {
                return Err(api_error(url, r.status().as_u16()))
            }
            Err(e) if attempt != 0 => return Err(network_error(url, &e)),
            _ => tokio::time::sleep(std::time::Duration::from_millis(300)).await,
        }
    }
    unreachable!()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn emits_public_text_as_events_arrive_across_arbitrary_utf8_boundaries() {
        for (wire, expected) in [
            ("data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"private\"}}]}\r\n\r\ndata: {\"choices\":[{\"delta\":{\"content\":\"车轮\"}}]}\r\n\r\n", "车轮"),
            ("event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"delta\":{\"type\":\"text_delta\",\"text\":\"轮毂\"}}\n\n", "轮毂"),
        ] {
            let mut events=Events::default();
            let seen=std::sync::Mutex::new(String::new());
            for byte in wire.as_bytes().chunks(1) {
                assert!(!events.feed(byte,&|s| seen.lock().unwrap().push_str(s)).unwrap());
            }
            assert_eq!(*seen.lock().unwrap(),expected);
            assert_eq!(events.answer,expected);
            assert!(events.feed(b"data: [DONE]\n\n",&|_| panic!()).unwrap());
        }
    }
}
