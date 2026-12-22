// src-tauri/src/airbot_forward.rs
// forwards one OpenAI-style chat body to the local llama-server and returns the raw JSON

use std::time::Duration;

use serde_json::Value;

pub async fn forward_chat(port: u16, mut body: Value) -> Result<Value, String> {
    if let Some(obj) = body.as_object_mut() {
        obj.insert("stream".to_string(), Value::Bool(false));
    }
    let url = format!("http://127.0.0.1:{port}/v1/chat/completions");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .body(body.to_string())
        .send()
        .await
        .map_err(|e| format!("Model request failed: {e}"))?;
    let status = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("Model response unreadable: {e}"))?;
    if !status.is_success() {
        return Err(format!("Model server returned HTTP {status}: {text}"));
    }
    serde_json::from_str(&text).map_err(|e| format!("Model response was not JSON: {e}"))
}
