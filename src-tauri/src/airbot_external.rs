// src-tauri/src/airbot_external.rs
// forwards Airbot requests to the user's OpenAI-compatible endpoint
// only the two OpenAI routes are accepted, and only the content-type
// header is forwarded from the frontend. the authorisation header is
// added here from the OS keychain and is only sent over HTTPS, or over
// plain HTTP to a loopback/private/LAN host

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

fn host_is_local(host: &str) -> bool {
    let host = host.trim_end_matches('.').to_ascii_lowercase();
    if host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") {
        return true;
    }
    if let Ok(ip) = host.parse::<std::net::Ipv4Addr>() {
        let [a, b, _, _] = ip.octets();
        return ip.is_loopback()
            || ip.is_unspecified()
            || ip.is_private()
            || ip.is_link_local()
            || ip.is_broadcast()
            || a == 100 && (64..=127).contains(&b); // CGNAT 100.64.0.0/10 (Tailscale etc.)
    }
    if let Ok(ip) = host.parse::<std::net::Ipv6Addr>() {
        return ip.is_loopback() || ip.is_unspecified() || (ip.segments()[0] & 0xfe00) == 0xfc00;
    }
    !host.contains('.') && !host.is_empty()
}

pub fn route_allowed(url: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(url) else {
        return false;
    };
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    if parsed.fragment().is_some() || parsed.query().is_some() {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let scheme_ok = match parsed.scheme() {
        "https" => true,
        "http" => host_is_local(host),
        _ => false,
    };
    if !scheme_ok {
        return false;
    }
    let path = parsed.path();
    ALLOWED_SUFFIXES
        .iter()
        .any(|s| path == *s || path.ends_with(s))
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
        EndEvent {
            id,
            status,
            error: error.map(|e| e.to_string()),
        },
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
                let _ = app.emit(
                    "airbot:external-chunk",
                    ChunkEvent {
                        id,
                        bytes: bytes.to_vec(),
                    },
                );
            }
            Err(_) => return end_event(&app, id, status, Some("The stream was interrupted.")),
        }
    }
    end_event(&app, id, status, None);
}

#[tauri::command]
pub async fn airbot_external_stream(
    app: tauri::AppHandle,
    id: u64,
    req: ExternalRequest,
) -> Result<(), String> {
    if req.method != "POST"
        || !req.url.ends_with("/v1/chat/completions")
        || !route_allowed(&req.url)
    {
        return Err("Unsupported external route.".to_string());
    }
    tauri::async_runtime::spawn(run_stream(app, id, req));
    Ok(())
}
