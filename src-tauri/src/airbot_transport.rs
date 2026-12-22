// src-tauri/src/airbot_transport.rs
// the only path from the webview to the Airbot model. the webview never reaches the
// llama-server port directly, so CSP connect-src is not involved.

use std::sync::Mutex;

use serde_json::Value;
use tauri::{AppHandle, Manager, Runtime};

use crate::airbot_forward::forward_chat;
use crate::llama_server::LlamaServerState;

#[tauri::command]
pub async fn airbot_chat<R: Runtime>(app: AppHandle<R>, body: Value) -> Result<Value, String> {
    let port = {
        let state = app.state::<Mutex<LlamaServerState>>();
        let guard = state.lock().map_err(|e| e.to_string())?;
        if !guard.is_ready() {
            return Err(
                "The Airbot model is not running. Start it from the Airbot panel first."
                    .to_string(),
            );
        }
        guard
            .port()
            .ok_or_else(|| "The Airbot model has no port.".to_string())?
    };
    forward_chat(port, body).await
}
