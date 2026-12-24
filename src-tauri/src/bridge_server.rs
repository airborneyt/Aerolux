// src-tauri/src/bridge_server.rs
//
// local websocket server for the AeroFlux M4L device
// single instance only

use futures_util::{SinkExt, StreamExt};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, oneshot, watch, Mutex};
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::Message;

// hardcoded static port
// use the same port on the m4l device
const BRIDGE_PORT: u16 = 39511;
const OUTBOUND_QUEUE_CAPACITY: usize = 512;
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(5);

struct ActiveConnection {
    id: u64,
    tx: mpsc::Sender<Message>,
    shutdown: oneshot::Sender<()>,
}

struct Inner {
    running: bool,
    active: Option<ActiveConnection>,
    accept_task: Option<JoinHandle<()>>,
    listener_shutdown: Option<watch::Sender<bool>>,
}

struct Shared {
    inner: Mutex<Inner>,
    next_connection_id: AtomicU64,
}

pub struct BridgeServerState {
    shared: Arc<Shared>,
}

pub fn init_state() -> BridgeServerState {
    BridgeServerState {
        shared: Arc::new(Shared {
            inner: Mutex::new(Inner {
                running: false,
                active: None,
                accept_task: None,
                listener_shutdown: None,
            }),
            next_connection_id: AtomicU64::new(0),
        }),
    }
}

/// starts the bridge listener if it is not already running
pub async fn start(app: &AppHandle) -> Result<bool, String> {
    let state = app.state::<BridgeServerState>();
    start_shared(&state.shared, app.clone()).await
}

async fn start_shared(shared: &Arc<Shared>, app: AppHandle) -> Result<bool, String> {
    // hold the lock across bind
    let mut inner = shared.inner.lock().await;
    if inner.running {
        return Ok(inner.active.is_some());
    }

    let listener = TcpListener::bind(("127.0.0.1", BRIDGE_PORT))
        .await
        .map_err(|e| format!("bridge: failed to bind port {BRIDGE_PORT}: {e}"))?;

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    inner.running = true;
    inner.listener_shutdown = Some(shutdown_tx);
    inner.accept_task = Some(tokio::spawn(accept_loop(
        listener,
        app,
        shared.clone(),
        shutdown_rx,
    )));
    drop(inner);

    Ok(false)
}

#[tauri::command]
pub async fn bridge_start(
    app: AppHandle,
    state: State<'_, BridgeServerState>,
) -> Result<bool, String> {
    start_shared(&state.shared, app).await
}

async fn accept_loop(
    listener: TcpListener,
    app: AppHandle,
    shared: Arc<Shared>,
    mut shutdown_rx: watch::Receiver<bool>,
) {
    loop {
        tokio::select! {
            _ = async {
                if !*shutdown_rx.borrow() {
                    let _ = shutdown_rx.changed().await;
                }
            } => break,
            accepted = listener.accept() => {
                match accepted {
                    Ok((stream, _addr)) => {
                        let id = shared.next_connection_id.fetch_add(1, Ordering::Relaxed) + 1;
                        let app = app.clone();
                        let shared = shared.clone();
                        let shutdown = shutdown_rx.clone();
                        tokio::spawn(async move {
                            handle_connection(stream, app, shared, id, shutdown).await;
                        });
                    }
                    Err(e) => {
                        eprintln!("bridge: accept failed: {e}");
                        tokio::time::sleep(Duration::from_millis(50)).await;
                    }
                }
            }
        }
    }
}

async fn handle_connection(
    stream: TcpStream,
    app: AppHandle,
    shared: Arc<Shared>,
    id: u64,
    mut listener_shutdown: watch::Receiver<bool>,
) {
    let ws_stream = tokio::select! {
        _ = async {
            if !*listener_shutdown.borrow() {
                let _ = listener_shutdown.changed().await;
            }
        } => return,
        result = tokio::time::timeout(
            HANDSHAKE_TIMEOUT,
            tokio_tungstenite::accept_async(stream),
        ) => {
            match result {
                Ok(Ok(ws)) => ws,
                Ok(Err(e)) => {
                    eprintln!("bridge: handshake failed: {e}");
                    return;
                }
                Err(_) => {
                    eprintln!("bridge: handshake timed out");
                    return;
                }
            }
        }
    };

    let (mut ws_write, mut ws_read) = ws_stream.split();
    let (tx, mut rx) = mpsc::channel::<Message>(OUTBOUND_QUEUE_CAPACITY);
    let (conn_shutdown_tx, mut conn_shutdown_rx) = oneshot::channel::<()>();

    {
        let mut inner = shared.inner.lock().await;
        if !inner.running || *listener_shutdown.borrow() {
            let _ = ws_write.send(Message::Close(None)).await;
            return;
        }
        // a new connection replaces the previous one
        if let Some(previous) = inner.active.take() {
            let _ = previous.shutdown.send(());
        }
        inner.active = Some(ActiveConnection {
            id,
            tx,
            shutdown: conn_shutdown_tx,
        });
        let _ = app.emit("bridge:connected", ());
    }

    let reason = loop {
        tokio::select! {
            _ = &mut conn_shutdown_rx => {
                let _ = ws_write.send(Message::Close(None)).await;
                break "bridge stopped";
            }
            _ = async {
                if !*listener_shutdown.borrow() {
                    let _ = listener_shutdown.changed().await;
                }
            } => {
                let _ = ws_write.send(Message::Close(None)).await;
                break "bridge stopped";
            }
            outbound = rx.recv() => {
                match outbound {
                    Some(message) => {
                        if ws_write.send(message).await.is_err() {
                            break "send failed";
                        }
                    }
                    None => {
                        let _ = ws_write.send(Message::Close(None)).await;
                        break "connection closed";
                    }
                }
            }
            incoming = ws_read.next() => {
                match incoming {
                    Some(Ok(Message::Text(text))) => {
                        let _ = app.emit("bridge:message", serde_json::json!({ "json": text }));
                    }
                    Some(Ok(Message::Close(_))) | None => break "connection closed",
                    Some(Ok(Message::Ping(payload))) => {
                        let _ = ws_write.send(Message::Pong(payload)).await;
                    }
                    Some(Ok(_)) => {}
                    Some(Err(e)) => {
                        eprintln!("bridge: read error: {e}");
                        break "connection error";
                    }
                }
            }
        }
    };

    let mut inner = shared.inner.lock().await;
    if inner.active.as_ref().is_some_and(|conn| conn.id == id) {
        inner.active = None;
        let _ = app.emit(
            "bridge:disconnected",
            serde_json::json!({ "reason": reason }),
        );
    }
}

#[tauri::command]
pub async fn bridge_stop(
    app: AppHandle,
    state: State<'_, BridgeServerState>,
) -> Result<(), String> {
    let mut inner = state.shared.inner.lock().await;
    inner.running = false;
    if let Some(shutdown) = inner.listener_shutdown.take() {
        let _ = shutdown.send(true);
    }
    if let Some(task) = inner.accept_task.take() {
        task.abort();
        // wait for the aborted listener task to be dropped
        let _ = task.await;
    }
    if let Some(active) = inner.active.take() {
        let _ = active.shutdown.send(());
        let _ = app.emit(
            "bridge:disconnected",
            serde_json::json!({ "reason": "bridge stopped" }),
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn bridge_send(
    json: String,
    state: State<'_, BridgeServerState>,
) -> Result<(), String> {
    let tx = {
        let inner = state.shared.inner.lock().await;
        match inner.active.as_ref() {
            Some(active) if inner.running => active.tx.clone(),
            _ => return Err("bridge: no client connected".to_string()),
        }
    };
    match tx.try_send(Message::Text(json)) {
        Ok(()) => Ok(()),
        Err(mpsc::error::TrySendError::Full(_)) => {
            Err("bridge: outbound queue is full".to_string())
        }
        Err(mpsc::error::TrySendError::Closed(_)) => {
            Err("bridge: connection closed".to_string())
        }
    }
}
