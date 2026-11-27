// src-tauri/src/bridge_server.rs
//
// local websocket server for the AeroFlux M4L device
// single instance only

use futures_util::{SinkExt, StreamExt};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use tokio::net::TcpListener;
use tokio::sync::mpsc::{self, Sender};
use tokio_tungstenite::tungstenite::Message;

// hardcoded static port
// use the same port on the m4l device
const BRIDGE_PORT: u16 = 39511;
const OUTBOUND_QUEUE_CAPACITY: usize = 256;

pub struct BridgeServerState {
    running: Arc<AtomicBool>,
    outbound: Arc<Mutex<Option<Sender<Message>>>>,
    task: Arc<Mutex<Option<tokio::task::JoinHandle<()>>>>,
}

pub fn init_state() -> Mutex<BridgeServerState> {
    Mutex::new(BridgeServerState {
        running: Arc::new(AtomicBool::new(false)),
        outbound: Arc::new(Mutex::new(None)),
        task: Arc::new(Mutex::new(None)),
    })
}

#[tauri::command]
pub async fn bridge_start(
    app: AppHandle,
    state: State<'_, Mutex<BridgeServerState>>,
) -> Result<(), String> {
    let (running, outbound, task) = {
        let guard = state.lock().map_err(|e| e.to_string())?;
        (
            guard.running.clone(),
            guard.outbound.clone(),
            guard.task.clone(),
        )
    };

    if running
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Ok(());
    }
    let listener = match TcpListener::bind(("127.0.0.1", BRIDGE_PORT)).await {
        Ok(listener) => listener,
        Err(error) => {
            running.store(false, Ordering::SeqCst);
            return Err(format!(
                "bridge: failed to bind port {BRIDGE_PORT}: {error}"
            ));
        }
    };
    if !running.load(Ordering::SeqCst) {
        return Err("bridge: start was cancelled before the listener became ready".to_string());
    }

    let handle = tokio::spawn(accept_loop(listener, app, running, outbound));
    *task.lock().map_err(|e| e.to_string())? = Some(handle);

    Ok(())
}

async fn accept_loop(
    listener: TcpListener,
    app: AppHandle,
    running: Arc<AtomicBool>,
    outbound: Arc<Mutex<Option<Sender<Message>>>>,
) {
    let mut shutdown_poll = tokio::time::interval(Duration::from_millis(100));
    loop {
        if !running.load(Ordering::SeqCst) {
            break;
        }

        let accepted = tokio::select! {
            _ = shutdown_poll.tick() => continue,
            result = listener.accept() => result,
        };
        let (tcp_stream, _addr) = match accepted {
            Ok(pair) => pair,
            Err(e) => {
                eprintln!("bridge: accept failed: {e}");
                continue;
            }
        };

        let ws_stream = match tokio_tungstenite::accept_async(tcp_stream).await {
            Ok(ws) => ws,
            Err(e) => {
                eprintln!("bridge: handshake failed: {e}");
                continue;
            }
        };

        let (mut ws_write, mut ws_read) = ws_stream.split();

        // new connection replaces previous one
        let (tx, mut rx) = mpsc::channel::<Message>(OUTBOUND_QUEUE_CAPACITY);
        *outbound.lock().unwrap() = Some(tx);

        let _ = app.emit("bridge:connected", ());

        // writer task
        tokio::spawn(async move {
            while let Some(msg) = rx.recv().await {
                if ws_write.send(msg).await.is_err() {
                    break;
                }
            }
        });

        // read loop
        let app_for_read = app.clone();
        let outbound_for_read = outbound.clone();
        let mut connection_shutdown_poll = tokio::time::interval(Duration::from_millis(100));
        loop {
            let next_message = tokio::select! {
                _ = connection_shutdown_poll.tick() => {
                    if !running.load(Ordering::SeqCst) { break; }
                    continue;
                }
                message = ws_read.next() => message,
            };
            let Some(msg) = next_message else {
                break;
            };
            match msg {
                Ok(Message::Text(text)) => {
                    let _ =
                        app_for_read.emit("bridge:message", serde_json::json!({ "json": text }));
                }
                Ok(Message::Close(_)) => break,
                Ok(_) => { /* ignore ping/pong/binary */ }
                Err(e) => {
                    eprintln!("bridge: read error: {e}");
                    break;
                }
            }
        }

        // connection ended
        *outbound_for_read.lock().unwrap() = None;
        let _ = app_for_read.emit(
            "bridge:disconnected",
            serde_json::json!({ "reason": "connection closed" }),
        );

        if !running.load(Ordering::SeqCst) {
            break;
        }
    }
}

#[tauri::command]
pub async fn bridge_stop(state: State<'_, Mutex<BridgeServerState>>) -> Result<(), String> {
    let (task, running, outbound) = {
        let guard = state.lock().map_err(|e| e.to_string())?;
        guard.running.store(false, Ordering::SeqCst);
        *guard.outbound.lock().map_err(|e| e.to_string())? = None;
        (
            guard.task.clone(),
            guard.running.clone(),
            guard.outbound.clone(),
        )
    };
    let handle = task.lock().map_err(|e| e.to_string())?.take();
    if let Some(handle) = handle {
        let _ = handle.await;
    }
    running.store(false, Ordering::SeqCst);
    *outbound.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

#[tauri::command]
pub fn bridge_send(json: String, state: State<'_, Mutex<BridgeServerState>>) -> Result<(), String> {
    let guard = state.lock().map_err(|e| e.to_string())?;
    let outbound = guard.outbound.lock().map_err(|e| e.to_string())?;
    match outbound.as_ref() {
        Some(tx) => tx
            .try_send(Message::Text(json))
            .map_err(|e| format!("bridge: outbound queue unavailable: {e}")),
        None => Err("bridge: no client connected".to_string()),
    }
}
