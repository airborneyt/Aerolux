// src-tauri/src/airbot_forward.rs
// forwards one OpenAI-style chat body to the local llama-server and returns the raw JSON.
// no Tauri types here, so it compiles and tests standalone.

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

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    async fn serve_once(status_line: &'static str, reply: &'static str) -> (u16, tokio::task::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let handle = tokio::spawn(async move {
            let (mut sock, _) = listener.accept().await.unwrap();
            let mut buf = Vec::new();
            let mut chunk = [0u8; 4096];
            loop {
                let n = sock.read(&mut chunk).await.unwrap();
                buf.extend_from_slice(&chunk[..n]);
                let text = String::from_utf8_lossy(&buf).to_string();
                if let Some(split) = text.find("\r\n\r\n") {
                    let len = text[..split]
                        .lines()
                        .find_map(|l| l.strip_prefix("content-length: ").or_else(|| l.strip_prefix("Content-Length: ")))
                        .and_then(|v| v.trim().parse::<usize>().ok())
                        .unwrap_or(0);
                    if text.len() >= split + 4 + len {
                        break;
                    }
                }
                if n == 0 {
                    break;
                }
            }
            let response = format!(
                "HTTP/1.1 {status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                reply.len()
            );
            sock.write_all(response.as_bytes()).await.unwrap();
            String::from_utf8_lossy(&buf).to_string()
        });
        (port, handle)
    }

    #[tokio::test]
    async fn forwards_tools_and_forces_non_streaming() {
        let reply = r#"{"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[{"id":"c1","type":"function","function":{"name":"add_node","arguments":"{}"}}]},"finish_reason":"tool_calls"}]}"#;
        let (port, server) = serve_once("200 OK", reply).await;
        let body = serde_json::json!({
            "messages": [{"role": "user", "content": "hi"}],
            "tools": [{"type": "function", "function": {"name": "add_node", "parameters": {}}}],
            "stream": true,
        });
        let out = forward_chat(port, body).await.expect("forward should succeed");
        let received = server.await.unwrap();
        assert!(received.contains("\"stream\":false"), "stream must be forced off: {received}");
        assert!(received.contains("\"tools\""), "tools must be forwarded: {received}");
        assert_eq!(out["choices"][0]["message"]["tool_calls"][0]["function"]["name"], "add_node");
    }

    #[tokio::test]
    async fn surfaces_http_errors_with_status_and_text() {
        let (port, server) = serve_once("500 Internal Server Error", r#"{"error":"oops"}"#).await;
        let err = forward_chat(port, serde_json::json!({"messages": []})).await.unwrap_err();
        server.await.unwrap();
        assert!(err.contains("500"), "{err}");
        assert!(err.contains("oops"), "{err}");
    }

    #[tokio::test]
    async fn reports_unreachable_server() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let err = forward_chat(port, serde_json::json!({"messages": []})).await.unwrap_err();
        assert!(err.starts_with("Model request failed"), "{err}");
    }
}