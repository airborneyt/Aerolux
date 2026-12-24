// src-tauri/src/kinetic_live.rs
// ============================================================================
// KINETIC LIVE OUTPUT
// ============================================================================

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use midir::{MidiInput, MidiInputConnection, MidiOutput, MidiOutputConnection};
use tauri::{AppHandle, Emitter, Manager};

use crate::launchpad::{DeviceProfile, Firmware, LaunchpadModel};

const SPIN_WINDOW: Duration = Duration::from_micros(50);
const IDLE_WAIT_TIMEOUT: Duration = Duration::from_millis(5);
const PORT_POLL_INTERVAL: Duration = Duration::from_millis(750);

// pad address list a device actually samples, resolved once per device from
// its logo/mode export choice. (addr, r-offset) pairs into the flat frame.
pub type AddressList = Vec<u8>; // sysex/live addresses, in the same order the JS-side frame packs them

// per-device shared state ––––––––––––––––––––––––––––––––––––––––––

type PendingFrame = Vec<(u8, [u8; 3])>; // (addr, rgb) pairs

struct DeviceShared {
    seq: AtomicU64,
    pending: Mutex<Option<PendingFrame>>,
    last_sent: Mutex<HashMap<u8, [u8; 3]>>,
    quantize: Mutex<Option<QuantizeConfig>>,
    quantize_epoch: AtomicU64,
    connected: AtomicBool,
    idle_gate: Mutex<()>,
    condvar: Condvar,
}

struct QuantizeConfig {
    palette: Vec<[u8; 3]>,
}

struct DeviceChannel {
    port_name: String,
    shared: Arc<DeviceShared>,
    addresses: AddressList,
    stop_flag: Arc<AtomicBool>,
}

#[derive(Default)]
pub struct KineticLiveState {
    devices: HashMap<String, DeviceChannel>,
    index_to_key: HashMap<u8, String>,
    key_to_index: HashMap<String, u8>,
    next_index: u8,
}

pub fn init_state() -> Mutex<KineticLiveState> {
    Mutex::new(KineticLiveState::default())
}

fn stop_existing(state: &mut KineticLiveState, key: &str) {
    if let Some(ch) = state.devices.remove(key) {
        ch.stop_flag.store(true, Ordering::SeqCst);
        ch.shared.condvar.notify_all();
    }
}

fn assign_index(state: &mut KineticLiveState, key: &str) -> Result<u8, String> {
    if let Some(&idx) = state.key_to_index.get(key) {
        return Ok(idx);
    }
    let start = state.next_index;
    for offset in 0..=255 {
        let idx = start.wrapping_add(offset as u8);
        if state.index_to_key.contains_key(&idx) {
            continue;
        }
        state.next_index = idx.wrapping_add(1);
        state.key_to_index.insert(key.to_string(), idx);
        state.index_to_key.insert(idx, key.to_string());
        return Ok(idx);
    }
    Err("no free device index available".to_string())
}

fn quantize_rgb(rgb: [u8; 3], cfg: &QuantizeConfig, cache: &mut HashMap<u32, [u8; 3]>) -> [u8; 3] {
    let key = (rgb[0] as u32) << 16 | (rgb[1] as u32) << 8 | rgb[2] as u32;
    if let Some(hit) = cache.get(&key) {
        return *hit;
    }
    let mut best = rgb;
    let mut best_dist = i32::MAX;
    for (i, entry) in cfg.palette.iter().enumerate() {
        if i == 0 {
            continue;
        }
        let dr = entry[0] as i32 - rgb[0] as i32;
        let dg = entry[1] as i32 - rgb[1] as i32;
        let db = entry[2] as i32 - rgb[2] as i32;
        let dist = dr * dr + dg * dg + db * db;
        if dist < best_dist {
            best_dist = dist;
            best = *entry;
        }
    }
    if cache.len() > 8192 {
        cache.clear();
    }
    cache.insert(key, best);
    best
}

// connect ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn kinetic_live_connect(
    app: AppHandle,
    state: tauri::State<'_, Mutex<KineticLiveState>>,
    key: String,
    port_name: String,
    addresses: AddressList,
    tolerance: Option<u8>,
    model: Option<String>,
    firmware: Option<String>,
) -> Result<u8, String> {
    let manual_model = match model.as_deref() {
        None | Some("") | Some("auto") => None,
        Some(id) => {
            Some(LaunchpadModel::from_id(id).ok_or_else(|| format!("unknown model '{id}'"))?)
        }
    };
    let manual_firmware = match firmware.as_deref() {
        None | Some("") | Some("auto") => None,
        Some(id) => Some(Firmware::from_id(id).ok_or_else(|| format!("unknown firmware '{id}'"))?),
    };

    let force_capability_query = manual_firmware == Some(Firmware::CoreFw);
    let probe_port = port_name.clone();
    let detection = tauri::async_runtime::spawn_blocking(move || {
        crate::launchpad::commands::identify_endpoint_forced(&probe_port, force_capability_query)
    })
    .await
    .ok();

    let profile = match detection {
        Some(detected) if detected.model != LaunchpadModel::Unknown => {
            detected.with_manual_overrides(manual_model, manual_firmware)
        }
        _ => DeviceProfile::from_manual(
            manual_model.unwrap_or(LaunchpadModel::ProMk1),
            manual_firmware.unwrap_or(Firmware::Stock),
            Some(port_name.clone()),
            "No Device Inquiry reply; Kinetic defaulted to the Launchpad Pro Mk1 protocol.",
        ),
    };

    let output = MidiOutput::new("aerolux-kinetic-live").map_err(|e| e.to_string())?;
    let port = output
        .ports()
        .into_iter()
        .find(|p| output.port_name(p).unwrap_or_default() == port_name)
        .ok_or("Output port not found")?;
    let conn = output
        .connect(&port, "aerolux-kinetic-live-out")
        .map_err(|e| e.to_string())?;

    let shared = Arc::new(DeviceShared {
        seq: AtomicU64::new(0),
        pending: Mutex::new(None),
        last_sent: Mutex::new(HashMap::new()),
        quantize: Mutex::new(None),
        quantize_epoch: AtomicU64::new(0),
        connected: AtomicBool::new(true),
        idle_gate: Mutex::new(()),
        condvar: Condvar::new(),
    });
    let stop_flag = Arc::new(AtomicBool::new(false));

    let tolerance_val = tolerance.unwrap_or(0);
    let device_key = key.clone();

    let mut guard = state.lock().map_err(|e| e.to_string())?;
    stop_existing(&mut guard, &key);
    let index = assign_index(&mut guard, &key)?;
    guard.devices.insert(
        key,
        DeviceChannel {
            port_name,
            shared: shared.clone(),
            addresses,
            stop_flag: stop_flag.clone(),
        },
    );
    drop(guard);

    spawn_device_thread(
        app,
        device_key,
        conn,
        shared,
        stop_flag,
        tolerance_val,
        profile,
    );
    Ok(index)
}

fn spawn_device_thread(
    app: AppHandle,
    key: String,
    mut conn: MidiOutputConnection,
    shared: Arc<DeviceShared>,
    stop_flag: Arc<AtomicBool>,
    tolerance: u8,
    profile: DeviceProfile,
) {
    thread::spawn(move || {
        let mut last_seen_seq: u64 = 0;
        let mut quantize_cache: HashMap<u32, [u8; 3]> = HashMap::new();
        let mut last_quantize_epoch: u64 = shared.quantize_epoch.load(Ordering::SeqCst);

        loop {
            if stop_flag.load(Ordering::SeqCst) {
                return;
            }
            if !shared.connected.load(Ordering::SeqCst) {
                if let Ok(guard) = shared.idle_gate.lock() {
                    let _ = shared.condvar.wait_timeout(guard, IDLE_WAIT_TIMEOUT);
                } else {
                    thread::sleep(IDLE_WAIT_TIMEOUT);
                }
                continue;
            }

            let spin_deadline = Instant::now() + SPIN_WINDOW;
            while shared.seq.load(Ordering::Acquire) == last_seen_seq {
                if stop_flag.load(Ordering::SeqCst) {
                    return;
                }
                if Instant::now() >= spin_deadline {
                    if let Ok(guard) = shared.idle_gate.lock() {
                        let _ = shared.condvar.wait_timeout(guard, IDLE_WAIT_TIMEOUT);
                    } else {
                        thread::sleep(IDLE_WAIT_TIMEOUT);
                    }
                } else {
                    std::hint::spin_loop();
                }
            }

            let seq_now = shared.seq.load(Ordering::Acquire);
            let frame = match shared.pending.lock() {
                Ok(mut pending) => pending.take(),
                Err(_) => {
                    last_seen_seq = seq_now;
                    continue;
                }
            };
            last_seen_seq = seq_now;
            let Some(frame) = frame else { continue };

            let quantize_epoch = shared.quantize_epoch.load(Ordering::SeqCst);
            if quantize_epoch != last_quantize_epoch {
                quantize_cache.clear();
                last_quantize_epoch = quantize_epoch;
            }
            if quantize_cache.len() > 8192 {
                quantize_cache.clear();
            }

            send_frame(
                &mut conn,
                &shared,
                &frame,
                tolerance,
                &mut quantize_cache,
                &app,
                &key,
                &profile,
            );
        }
    });
}

#[allow(clippy::too_many_arguments)]
fn send_frame(
    conn: &mut MidiOutputConnection,
    shared: &DeviceShared,
    frame: &[(u8, [u8; 3])],
    tolerance: u8,
    quantize_cache: &mut HashMap<u32, [u8; 3]>,
    app: &AppHandle,
    key: &str,
    profile: &DeviceProfile,
) {
    let tolerance = tolerance as i16;
    let Ok(quantize_cfg) = shared.quantize.lock() else {
        return;
    };
    let Ok(mut last_sent) = shared.last_sent.lock() else {
        return;
    };

    let mut updates: Vec<crate::launchpad::LedUpdate> = Vec::new();
    for (addr, rgb) in frame {
        let rgb = match quantize_cfg.as_ref() {
            Some(cfg) => quantize_rgb(*rgb, cfg, quantize_cache),
            None => *rgb,
        };

        let changed = match last_sent.get(addr) {
            Some(prev) => {
                (prev[0] as i16 - rgb[0] as i16).abs() > tolerance
                    || (prev[1] as i16 - rgb[1] as i16).abs() > tolerance
                    || (prev[2] as i16 - rgb[2] as i16).abs() > tolerance
            }
            None => true,
        };
        if !changed {
            continue;
        }

        last_sent.insert(*addr, rgb);
        updates.push(crate::launchpad::LedUpdate::new(
            *addr,
            crate::launchpad::Rgb6::from_array(rgb),
        ));
    }
    drop(last_sent);
    drop(quantize_cfg);

    if updates.is_empty() {
        return;
    }

    for msg in profile.encode(&updates) {
        if conn.send(&msg).is_err() {
            mark_disconnected(shared, app, key);
            return;
        }
    }
}

fn mark_disconnected(shared: &DeviceShared, app: &AppHandle, key: &str) {
    if shared.connected.swap(false, Ordering::SeqCst) {
        let _ = app.emit("kinetic:device-disconnected", key);
    }
}

// batched push (one call per frame all devices) ––––––––––––––––––––

#[tauri::command]
pub fn kinetic_live_push_batch(state: tauri::State<Mutex<KineticLiveState>>, payload: Vec<u8>) {
    let Ok(guard) = state.lock() else {
        return;
    };

    let mut cursor = 0usize;
    while cursor < payload.len() {
        let device_index = payload[cursor];
        cursor += 1;

        let Some(key) = guard.index_to_key.get(&device_index) else {
            break;
        };
        let Some(channel) = guard.devices.get(key) else {
            break;
        };

        let pad_count = channel.addresses.len();
        let bytes_needed = pad_count * 3;
        if cursor + bytes_needed > payload.len() {
            break;
        }

        let slice = &payload[cursor..cursor + bytes_needed];
        cursor += bytes_needed;

        if !channel.shared.connected.load(Ordering::SeqCst) {
            continue;
        }

        let mut frame = Vec::with_capacity(pad_count);
        for (i, addr) in channel.addresses.iter().enumerate() {
            let base = i * 3;
            frame.push((*addr, [slice[base], slice[base + 1], slice[base + 2]]));
        }

        if let Ok(mut pending) = channel.shared.pending.lock() {
            *pending = Some(frame);
            channel.shared.seq.fetch_add(1, Ordering::Release);
            channel.shared.condvar.notify_one();
        }
    }
}

// quantise toggle ––––––––––––––––––––––––––––––––––––––––––––––––––

#[tauri::command]
pub fn kinetic_live_set_quantize(
    state: tauri::State<Mutex<KineticLiveState>>,
    key: String,
    enabled: bool,
    palette: Option<Vec<[u8; 3]>>,
) -> Result<(), String> {
    let guard = state.lock().unwrap();
    let channel = guard.devices.get(&key).ok_or("Device not connected")?;
    let mut q = channel.shared.quantize.lock().unwrap();
    *q = if enabled {
        Some(QuantizeConfig {
            palette: palette.unwrap_or_default(),
        })
    } else {
        None
    };
    Ok(())
}

// disconnect –––––––––––––––––––––––––––––––––––––––––––––––––––––––

#[tauri::command]
pub fn kinetic_live_disconnect(state: tauri::State<Mutex<KineticLiveState>>, key: String) {
    let mut guard = state.lock().unwrap();
    stop_existing(&mut guard, &key);
}

// background disconnect poll –––––––––––––––––––––––––––––––––––––––

pub fn spawn_port_poll(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(PORT_POLL_INTERVAL);

        let live_ports: Vec<String> = match MidiOutput::new("aerolux-kinetic-poll") {
            Ok(out) => out
                .ports()
                .iter()
                .filter_map(|p| out.port_name(p).ok())
                .collect(),
            Err(_) => continue,
        };

        let state = app.state::<Mutex<KineticLiveState>>();
        let guard = state.lock().unwrap();
        for (key, channel) in guard.devices.iter() {
            if !channel.shared.connected.load(Ordering::SeqCst) {
                continue;
            }
            if !live_ports.contains(&channel.port_name) {
                mark_disconnected(&channel.shared, &app, key);
            }
        }
    });
}

// input ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
pub struct KineticInputState {
    connections: HashMap<String, MidiInputConnection<()>>,
}

impl KineticInputState {
    pub fn new() -> Self {
        Self {
            connections: HashMap::new(),
        }
    }
}

#[tauri::command]
pub fn midi_list_inputs() -> Vec<String> {
    let Ok(input) = MidiInput::new("aerolux-input-enum") else {
        return Vec::new();
    };
    input
        .ports()
        .iter()
        .filter_map(|p| input.port_name(p).ok())
        .collect()
}

#[tauri::command]
pub fn kinetic_input_connect(
    app: AppHandle,
    state: tauri::State<Mutex<KineticInputState>>,
    key: String,
    port_name: String,
) -> Result<(), String> {
    let input = MidiInput::new("aerolux-kinetic-in").map_err(|e| e.to_string())?;
    let port = input
        .ports()
        .into_iter()
        .find(|p| input.port_name(p).unwrap_or_default() == port_name)
        .ok_or("Input port not found")?;

    let emit_key = key.clone();
    let conn = input
        .connect(
            &port,
            "aerolux-kinetic-in",
            move |_, msg, _| {
                if msg.len() < 3 {
                    return;
                }
                let pressed = match msg[0] & 0xF0 {
                    0x90 => msg[2] > 0,
                    0x80 => false,
                    _ => return,
                };
                let _ = app.emit(
                    "kinetic:pad-input",
                    serde_json::json!({ "key": emit_key, "pad": msg[1], "pressed": pressed, "velocity": msg[2] }),
                );
            },
            (),
        )
        .map_err(|e| e.to_string())?;

    state.lock().unwrap().connections.insert(key, conn);
    Ok(())
}

#[tauri::command]
pub fn kinetic_input_disconnect(state: tauri::State<Mutex<KineticInputState>>, key: String) {
    state.lock().unwrap().connections.remove(&key);
}
