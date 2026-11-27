// src-tauri/src/airbot_external.rs
// forwards Airbot requests to the user's OpenAI-compatible endpoint
// only the two OpenAI routes are accepted, and only the content-type and authorization
// headers are forwarded. the key is never logged, stored, or echoed in an error.

use std::collections::HashMap;
use std::time::Duration;

use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub struct ExternalRequest {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub body: Option<serde_json::Value>,
}

#[derive(Serialize)]
pub struct ExternalResponse {
    pub status: u16,
    pub text: String,
}

const ALLOWED_SUFFIXES: [&str; 2] = ["/v1/chat/completions", "/v1/models"];

pub fn route_allowed(url: &str) -> bool {
    let scheme_ok = url.starts_with("https://") || url.starts_with("http://");
    scheme_ok && ALLOWED_SUFFIXES.iter().any(|s| url.ends_with(s))
}

pub fn header_allowed(name: &str) -> bool {
    name.eq_ignore_ascii_case("content-type")
}

pub async fn forward(req: ExternalRequest) -> Result<ExternalResponse, String> {
    if !route_allowed(&req.url) {
        return Err("Unsupported external route.".to_string());
    }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|_| "Could not start the request client.".to_string())?;
    let mut builder = match req.method.as_str() {
        "GET" => client.get(&req.url),
        "POST" => client.post(&req.url),
        _ => return Err("Unsupported method.".to_string()),
    };
    for (name, value) in req.headers.iter() {
        if header_allowed(name.as_str()) {
            builder = builder.header(name.as_str(), value.as_str());
        }
    }
    if let Some(key) = crate::airbot_keychain::load_api_key() {
        builder = builder.header("authorization", format!("Bearer {key}"));
    }
    if let Some(body) = req.body.as_ref() {
        // non-streaming, as with the local forwarder: the adapter parses whole bodies
        let mut body = body.clone();
        if let Some(obj) = body.as_object_mut() {
            obj.insert("stream".to_string(), serde_json::Value::Bool(false));
        }
        builder = builder.body(body.to_string());
    }
    let resp = builder
        .send()
        .await
        .map_err(|_| "External endpoint request failed.".to_string())?;
    let status = resp.status().as_u16();
    let text = resp
        .text()
        .await
        .map_err(|_| "External endpoint response was unreadable.".to_string())?;
    Ok(ExternalResponse { status, text })
}

#[tauri::command]
pub async fn airbot_external_request(req: ExternalRequest) -> Result<ExternalResponse, String> {
    forward(req).await
}

#[derive(Clone, Serialize)]
struct ChunkEvent {
    id: u64,
    bytes: Vec<u8>,
}

#[derive(Clone, Serialize)]
struct EndEvent {
    id: u64,
    status: u16,
    error: Option<String>,
}

fn end_event(app: &tauri::AppHandle, id: u64, status: u16, error: Option<&str>) {
    use tauri::Emitter;
    let _ = app.emit(
        "airbot:external-end",
        EndEvent { id, status, error: error.map(|e| e.to_string()) },
    );
}

// Forwards the raw response bytes as they arrive. The webview parses the server-sent events.
async fn run_stream(app: tauri::AppHandle, id: u64, req: ExternalRequest) {
    use futures_util::StreamExt;
    use tauri::Emitter;

    let client = match reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(300))
        .build()
    {
        Ok(c) => c,
        Err(_) => return end_event(&app, id, 0, Some("Could not start the request client.")),
    };
    let mut body = req.body.unwrap_or(serde_json::Value::Null);
    if let Some(obj) = body.as_object_mut() {
        obj.insert("stream".to_string(), serde_json::Value::Bool(true));
    }
    let mut builder = client
        .post(&req.url)
        .header("content-type", "application/json")
        .body(body.to_string());
    if let Some(key) = crate::airbot_keychain::load_api_key() {
        builder = builder.header("authorization", format!("Bearer {key}"));
    }
    let resp = match builder.send().await {
        Ok(r) => r,
        Err(_) => return end_event(&app, id, 0, Some("External endpoint request failed.")),
    };
    let status = resp.status().as_u16();
    if !resp.status().is_success() {
        return end_event(&app, id, status, Some("The endpoint returned an error."));
    }
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        match chunk {
            Ok(bytes) => {
                let _ = app.emit("airbot:external-chunk", ChunkEvent { id, bytes: bytes.to_vec() });
            }
            Err(_) => return end_event(&app, id, status, Some("The stream was interrupted.")),
        }
    }
    end_event(&app, id, status, None);
}

#[tauri::command]
pub async fn airbot_external_stream(app: tauri::AppHandle, id: u64, req: ExternalRequest) -> Result<(), String> {
    if req.method != "POST" || !req.url.ends_with("/v1/chat/completions") || !route_allowed(&req.url) {
        return Err("Unsupported external route.".to_string());
    }
    tauri::async_runtime::spawn(run_stream(app, id, req));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_two_openai_routes_are_allowed() {
        assert!(route_allowed("https://api.example.com/v1/chat/completions"));
        assert!(route_allowed("http://192.168.1.5:8000/v1/models"));
        assert!(!route_allowed("https://api.example.com/v1/files"));
        assert!(!route_allowed("ftp://api.example.com/v1/models"));
        assert!(!route_allowed("https://api.example.com/v1/chat/completions/../../secrets"));
    }

    #[test]
    fn only_content_type_and_authorization_are_forwarded() {
        assert!(!header_allowed("Authorization"));
        assert!(header_allowed("content-type"));
        assert!(!header_allowed("cookie"));
        assert!(!header_allowed("x-forwarded-for"));
    }
}