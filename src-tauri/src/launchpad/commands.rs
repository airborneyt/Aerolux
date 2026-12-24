// src-tauri/src/launchpad/commands.rs
//! midir/Tauri glue for the Launchpad device layer
//! only launchpad module that touches midi ports

use std::collections::BTreeSet;
use std::sync::mpsc;
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use midir::{MidiInput, MidiOutput, MidiOutputConnection};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

use super::firmware::Firmware;
use super::inquiry::{
    parse_capability_reply, parse_identity_reply, CapabilityReply, Identification, IdentityReply,
    COREFW_CAPABILITY_QUERY, UNIVERSAL_DEVICE_INQUIRY,
};
use super::model::{guess_model_from_port_name, LaunchpadModel};
use super::profile::{diagnostics_json, endpoint_kind, port_is_launchpad, DeviceProfile};
use super::protocol::{LedUpdate, Rgb6};

const INQUIRY_TIMEOUT: Duration = Duration::from_millis(450);
const CAPABILITY_TIMEOUT: Duration = Duration::from_millis(350);
const HOTPLUG_POLL: Duration = Duration::from_millis(1500);

#[derive(Clone, Debug, Default)]
pub struct Overrides {
    pub model: Option<LaunchpadModel>,
    pub firmware: Option<Firmware>,
    pub input: Option<String>,
    pub output: Option<String>,
}

#[derive(Clone, Debug)]
pub struct ScannedDevice {
    pub output: String,
    pub input: Option<String>,
    pub identification: Option<Identification>,
    pub profile: DeviceProfile,
}

pub struct ActiveConnection {
    pub output: String,
    pub conn: MidiOutputConnection,
    pub profile: DeviceProfile,
}

#[derive(Default)]
pub struct LaunchpadState {
    pub active: Option<ActiveConnection>,
    pub overrides: Overrides,
    pub scan: Vec<ScannedDevice>,
    pub scan_rev: u64,
    pub active_lost: bool,
}

// port helpers –––––––––––––––––––––––––––––––––––––––––––––––––––––

fn list_outputs() -> Vec<String> {
    let Ok(out) = MidiOutput::new("aerolux-launchpad-enum") else {
        return Vec::new();
    };
    out.ports()
        .iter()
        .filter_map(|p| out.port_name(p).ok())
        .collect()
}

fn list_inputs() -> Vec<String> {
    let Ok(input) = MidiInput::new("aerolux-launchpad-in-enum") else {
        return Vec::new();
    };
    input
        .ports()
        .iter()
        .filter_map(|p| input.port_name(p).ok())
        .collect()
}

/// collapse platform differences such as `MIDIOUT2 (LPProMK3 MIDI)` vs
/// `MIDIIN2 (LPProMK3 MIDI)` down to `lppromk3 midi`
pub fn normalize_port_name(name: &str) -> String {
    let lowered = name.to_ascii_lowercase();
    let inside = lowered.find('(').and_then(|open| {
        lowered[open + 1..]
            .find(')')
            .map(|close| &lowered[open + 1..open + 1 + close])
    });
    let mut n = inside.unwrap_or(&lowered).to_string();
    for suffix in [" in", " out", " input", " output"] {
        if let Some(stripped) = n.strip_suffix(suffix) {
            n = stripped.to_string();
        }
    }
    n.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn choose_input(output: &str, inputs: &[String], forced: Option<&str>) -> Option<String> {
    if let Some(forced) = forced {
        if let Some(hit) = inputs.iter().find(|i| i.as_str() == forced) {
            return Some(hit.clone());
        }
    }
    let key = normalize_port_name(output);
    if let Some(hit) = inputs.iter().find(|i| normalize_port_name(i) == key) {
        return Some(hit.clone());
    }
    inputs
        .iter()
        .find(|i| {
            let ik = normalize_port_name(i);
            !ik.is_empty() && (ik.contains(&key) || key.contains(&ik))
        })
        .cloned()
}

fn open_output(name: &str) -> Result<MidiOutputConnection, String> {
    let out = MidiOutput::new("aerolux-launchpad-out").map_err(|e| e.to_string())?;
    let port = out
        .ports()
        .into_iter()
        .find(|p| out.port_name(p).ok().as_deref() == Some(name))
        .ok_or_else(|| format!("output port '{name}' not found"))?;
    out.connect(&port, "aerolux-launchpad-out")
        .map_err(|e| e.to_string())
}

fn wait_for<F, T>(rx: &mpsc::Receiver<Vec<u8>>, timeout: Duration, mut parse: F) -> Option<T>
where
    F: FnMut(&[u8]) -> Option<T>,
{
    let deadline = Instant::now() + timeout;
    loop {
        let remaining = deadline.checked_duration_since(Instant::now())?;
        match rx.recv_timeout(remaining) {
            Ok(bytes) => {
                if let Some(value) = parse(&bytes) {
                    return Some(value);
                }
            }
            Err(_) => return None,
        }
    }
}

struct ProbeResult {
    identity: IdentityReply,
    capabilities: Option<CapabilityReply>,
}

fn probe_output(
    output: &str,
    input: Option<&str>,
    query_capabilities: bool,
) -> Result<ProbeResult, String> {
    let input_name = input.ok_or_else(|| "no matching input port".to_string())?;
    let mut conn = open_output(output)?;

    let midi_in = MidiInput::new("aerolux-launchpad-inquiry").map_err(|e| e.to_string())?;
    let port = midi_in
        .ports()
        .into_iter()
        .find(|p| midi_in.port_name(p).ok().as_deref() == Some(input_name))
        .ok_or_else(|| format!("input port '{input_name}' not found"))?;
    let (tx, rx) = mpsc::channel();
    let _input_conn = midi_in
        .connect(
            &port,
            "aerolux-launchpad-inquiry",
            move |_stamp, message, _| {
                let _ = tx.send(message.to_vec());
            },
            (),
        )
        .map_err(|e| e.to_string())?;

    conn.send(&UNIVERSAL_DEVICE_INQUIRY)
        .map_err(|e| e.to_string())?;
    let identity = wait_for(&rx, INQUIRY_TIMEOUT, parse_identity_reply)
        .ok_or_else(|| "no Device Inquiry reply".to_string())?;

    let capabilities = if query_capabilities {
        conn.send(&COREFW_CAPABILITY_QUERY)
            .map_err(|e| e.to_string())?;
        wait_for(&rx, CAPABILITY_TIMEOUT, parse_capability_reply)
    } else {
        None
    };

    Ok(ProbeResult {
        identity,
        capabilities,
    })
}

fn identification_from_probe(output: &str, probe: ProbeResult) -> Identification {
    let mut identification = Identification::from_identity(probe.identity, Some(output));
    if let Some(caps) = probe.capabilities {
        identification.apply_capabilities(caps);
    }
    identification
}

/// probe an endpoint to find its capabilities
fn identify_with_capabilities(output: &str, input: Option<&str>) -> Option<Identification> {
    let probe = probe_output(output, input, false).ok()?;
    let mut identification = identification_from_probe(output, probe);
    if identification.firmware == Firmware::CoreFw && identification.corefw_capabilities.is_none() {
        if let Ok(probe) = probe_output(output, input, true) {
            identification = identification_from_probe(output, probe);
        }
    }
    Some(identification)
}

pub fn identify_endpoint_forced(output: &str, force_capability_query: bool) -> DeviceProfile {
    identify_endpoint_inner(output, force_capability_query)
}

fn identify_endpoint_inner(output: &str, force_capability_query: bool) -> DeviceProfile {
    let inputs = list_inputs();
    let input = choose_input(output, &inputs, None);
    let identification = if force_capability_query {
        probe_output(output, input.as_deref(), true)
            .ok()
            .map(|probe| identification_from_probe(output, probe))
    } else {
        identify_with_capabilities(output, input.as_deref())
    };
    build_profile(identification, &Overrides::default(), output)
}

fn build_profile(
    identification: Option<Identification>,
    overrides: &Overrides,
    output: &str,
) -> DeviceProfile {
    match identification {
        Some(id) => DeviceProfile::from_identification(
            id,
            overrides.model,
            overrides.firmware,
            Some(output.to_string()),
        ),
        None => {
            let model = overrides
                .model
                .or_else(|| guess_model_from_port_name(output))
                .unwrap_or(LaunchpadModel::Unknown);
            let firmware = overrides.firmware.unwrap_or(Firmware::Stock);
            DeviceProfile::from_manual(
                model,
                firmware,
                Some(output.to_string()),
                if model == LaunchpadModel::Unknown {
                    "No Device Inquiry reply. Select the model manually if this is a Launchpad."
                } else {
                    "No Device Inquiry reply; the model was guessed from the port name and must be confirmed."
                },
            )
        }
    }
}

fn scan(overrides: &Overrides) -> Vec<ScannedDevice> {
    let outputs = list_outputs();
    let inputs = list_inputs();
    let mut devices = Vec::new();

    for output in outputs {
        let input = choose_input(&output, &inputs, overrides.input.as_deref());
        if !port_is_launchpad(&output) {
            continue;
        }

        let identification = if overrides.firmware == Some(Firmware::CoreFw) {
            probe_output(&output, input.as_deref(), true)
                .ok()
                .map(|probe| identification_from_probe(&output, probe))
        } else {
            identify_with_capabilities(&output, input.as_deref())
        };

        let profile = build_profile(identification.clone(), overrides, &output);
        if profile.model != LaunchpadModel::Unknown
            || identification.is_some()
            || port_is_launchpad(&output)
        {
            devices.push(ScannedDevice {
                output,
                input,
                identification,
                profile,
            });
        }
    }

    devices
}

fn apply_overrides(state: &mut LaunchpadState) {
    let overrides = state.overrides.clone();
    for device in &mut state.scan {
        device.profile = build_profile(device.identification.clone(), &overrides, &device.output);
    }
    let active_identification = state.active.as_ref().and_then(|active| {
        state
            .scan
            .iter()
            .find(|d| d.output == active.output)
            .and_then(|d| d.identification.clone())
    });
    if let Some(active) = state.active.as_mut() {
        active.profile = build_profile(active_identification, &overrides, &active.output);
    }
}

fn status_json(state: &LaunchpadState) -> Value {
    let active = state.active.as_ref().map(|a| a.profile.to_json());
    let mut value = diagnostics_json(
        &state
            .scan
            .iter()
            .map(|d| d.profile.clone())
            .collect::<Vec<_>>(),
        state.active.as_ref().map(|a| &a.profile),
    );
    value["scan_rev"] = json!(state.scan_rev);
    value["active"] = active.unwrap_or(Value::Null);
    value["active_endpoint"] = json!(state.active.as_ref().map(|a| a.output.clone()));
    value["active_lost"] = json!(state.active_lost);
    value["overrides"] = json!({
        "model": state.overrides.model.map(|m| m.id()),
        "firmware": state.overrides.firmware.map(|f| f.id()),
        "input": state.overrides.input.clone(),
        "output": state.overrides.output.clone(),
    });
    value["devices"] = json!(state
        .scan
        .iter()
        .map(|d| {
            let mut v = d.profile.to_json();
            v["input"] = json!(d.input);
            v["output"] = json!(d.output);
            v
        })
        .collect::<Vec<_>>());
    value
}

fn send_messages(conn: &mut MidiOutputConnection, messages: &[Vec<u8>]) -> Result<(), String> {
    for message in messages {
        conn.send(message).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn parse_manual_model(value: Option<String>) -> Result<Option<LaunchpadModel>, String> {
    match value.as_deref() {
        None | Some("") | Some("auto") => Ok(None),
        Some(id) => LaunchpadModel::from_id(id)
            .map(Some)
            .ok_or_else(|| format!("unknown model '{id}'")),
    }
}

fn parse_manual_firmware(value: Option<String>) -> Result<Option<Firmware>, String> {
    match value.as_deref() {
        None | Some("") | Some("auto") => Ok(None),
        Some(id) => Firmware::from_id(id)
            .map(Some)
            .ok_or_else(|| format!("unknown firmware '{id}'")),
    }
}

// discovery commands –––––––––––––––––––––––––––––––––––––––––––––––

#[tauri::command]
pub async fn launchpad_scan_devices(app: AppHandle) -> Result<Value, String> {
    let overrides = {
        let state = app.state::<Mutex<LaunchpadState>>();
        let guard = state.lock().map_err(|_| "launchpad state poisoned")?;
        guard.overrides.clone()
    };
    let devices = tauri::async_runtime::spawn_blocking(move || scan(&overrides))
        .await
        .map_err(|e| e.to_string())?;

    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    guard.scan = devices;
    guard.scan_rev += 1;
    if let Some(active) = &guard.active {
        guard.active_lost = !list_outputs().iter().any(|p| p == &active.output);
    }
    Ok(status_json(&guard))
}

#[tauri::command]
pub fn launchpad_set_model(app: AppHandle, model: Option<String>) -> Result<Value, String> {
    let parsed = parse_manual_model(model)?;
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    guard.overrides.model = parsed;
    apply_overrides(&mut guard);
    guard.scan_rev += 1;
    Ok(status_json(&guard))
}

#[tauri::command]
pub fn launchpad_set_firmware(app: AppHandle, firmware: Option<String>) -> Result<Value, String> {
    let parsed = parse_manual_firmware(firmware)?;
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    guard.overrides.firmware = parsed;
    apply_overrides(&mut guard);
    guard.scan_rev += 1;
    Ok(status_json(&guard))
}

#[tauri::command]
pub fn launchpad_set_endpoint(
    app: AppHandle,
    input: Option<String>,
    output: Option<String>,
) -> Result<Value, String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    guard.overrides.input = input.filter(|s| !s.is_empty());
    guard.overrides.output = output.filter(|s| !s.is_empty());
    guard.scan_rev += 1;
    Ok(status_json(&guard))
}

#[tauri::command]
pub fn launchpad_status(app: AppHandle) -> Result<Value, String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    Ok(status_json(&guard))
}

#[tauri::command]
pub async fn launchpad_connect(
    app: AppHandle,
    output: Option<String>,
    input: Option<String>,
) -> Result<Value, String> {
    let (output_name, input_override, overrides) = {
        let state = app.state::<Mutex<LaunchpadState>>();
        let guard = state.lock().map_err(|_| "launchpad state poisoned")?;
        (
            output
                .clone()
                .or_else(|| guard.overrides.output.clone())
                .or_else(|| guard.active.as_ref().map(|a| a.output.clone()))
                .or_else(|| guard.scan.first().map(|d| d.output.clone()))
                .ok_or_else(|| "no output port selected".to_string())?,
            input.or_else(|| guard.overrides.input.clone()),
            guard.overrides.clone(),
        )
    };

    let inputs = list_inputs();
    let chosen_input = choose_input(&output_name, &inputs, input_override.as_deref());
    let force_caps = overrides.firmware == Some(Firmware::CoreFw);
    let identification = tauri::async_runtime::spawn_blocking({
        let output_name = output_name.clone();
        let chosen_input = chosen_input.clone();
        move || {
            if force_caps {
                probe_output(&output_name, chosen_input.as_deref(), true)
                    .ok()
                    .map(|probe| identification_from_probe(&output_name, probe))
            } else {
                identify_with_capabilities(&output_name, chosen_input.as_deref())
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?;

    let profile = build_profile(identification, &overrides, &output_name);
    let conn = open_output(&output_name)?;

    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    guard.active = Some(ActiveConnection {
        output: output_name.clone(),
        conn,
        profile,
    });
    guard.active_lost = false;
    Ok(status_json(&guard))
}

#[tauri::command]
pub fn launchpad_disconnect(app: AppHandle) -> Result<Value, String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    if let Some(mut active) = guard.active.take() {
        let clear = active.profile.clear_basic();
        let _ = send_messages(&mut active.conn, &clear);
    }
    guard.active_lost = false;
    Ok(status_json(&guard))
}

#[tauri::command]
pub fn launchpad_output_test(app: AppHandle) -> Result<Value, String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    let active = guard
        .active
        .as_mut()
        .ok_or_else(|| "connect a Launchpad output first".to_string())?;
    let messages = active.profile.test_messages();
    if messages.is_empty() {
        return Err(format!(
            "{} does not support an output test yet",
            active.profile.model.label()
        ));
    }
    send_messages(&mut active.conn, &messages)?;
    Ok(json!({ "messages": messages.len(), "profile": active.profile.to_json() }))
}

#[tauri::command]
pub fn launchpad_clear_leds(app: AppHandle, all: Option<bool>) -> Result<Value, String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    let active = guard
        .active
        .as_mut()
        .ok_or_else(|| "connect a Launchpad output first".to_string())?;
    let messages = if all.unwrap_or(true) {
        active.profile.clear_all()
    } else {
        active.profile.clear_basic()
    };
    send_messages(&mut active.conn, &messages)?;
    Ok(json!({ "messages": messages.len() }))
}

#[tauri::command]
pub fn launchpad_set_programmer_mode(app: AppHandle, enabled: bool) -> Result<Value, String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    let active = guard
        .active
        .as_mut()
        .ok_or_else(|| "connect a Launchpad output first".to_string())?;
    let message = super::protocol::programmer_mode_message(active.profile.model, enabled)
        .ok_or_else(|| {
            format!(
                "Programmer Mode is not available on the {}",
                active.profile.model.label()
            )
        })?;
    send_messages(&mut active.conn, &[message])?;
    Ok(json!({ "enabled": enabled }))
}

#[tauri::command]
pub fn launchpad_diagnostics_text(app: AppHandle) -> Result<String, String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    let mut lines = Vec::new();
    lines.push("Aerolux Launchpad diagnostics".to_string());
    lines.push(format!("Scan revision: {}", guard.scan_rev));
    lines.push(format!(
        "Manual overrides: model={:?}, firmware={:?}, input={:?}, output={:?}",
        guard.overrides.model.map(|m| m.id()),
        guard.overrides.firmware.map(|f| f.id()),
        guard.overrides.input,
        guard.overrides.output
    ));
    if let Some(active) = &guard.active {
        lines.push(format!(
            "Active: {} (lost={})",
            active.output, guard.active_lost
        ));
        lines.push(format!(
            "  {} | {} | {} | {}",
            active.profile.model.label(),
            active.profile.firmware.label(),
            active.profile.protocol.label(),
            active.profile.confidence
        ));
        if let Some(identity) = &active.profile.identity {
            lines.push(format!(
                "  identity family=0x{:04X} member=0x{:04X} version={} ({})",
                identity.family,
                identity.member,
                identity.version_string(),
                identity.version_hex()
            ));
        }
        for warning in &active.profile.warnings {
            lines.push(format!("  warning: {warning}"));
        }
    } else {
        lines.push("Active: none".to_string());
    }
    for device in &guard.scan {
        lines.push(format!(
            "- {} [input: {}]",
            device.output,
            device.input.as_deref().unwrap_or("none")
        ));
        lines.push(format!(
            "  {} | {} | {} | {}",
            device.profile.model.label(),
            device.profile.firmware.label(),
            device.profile.protocol.label(),
            device.profile.confidence
        ));
        if let Some(identity) = &device.profile.identity {
            lines.push(format!(
                "  identity family=0x{:04X} member=0x{:04X} version={} ({})",
                identity.family,
                identity.member,
                identity.version_string(),
                identity.version_hex()
            ));
        }
        for warning in &device.profile.warnings {
            lines.push(format!("  warning: {warning}"));
        }
    }
    if guard.scan.is_empty() {
        lines.push("No Launchpad devices found.".to_string());
    }
    lines.push(format!(
        "Endpoint kinds: {}",
        guard
            .scan
            .iter()
            .map(|d| format!("{}={}", d.output, endpoint_kind(&d.output)))
            .collect::<Vec<_>>()
            .join(", ")
    ));
    Ok(lines.join("\n"))
}

// legacy commands ––––––––––––––––––––––––––––––––––––––––––––––––––

#[tauri::command]
pub fn midi_list_devices() -> Vec<String> {
    let Ok(output) = MidiOutput::new("aerolux") else {
        return Vec::new();
    };
    output
        .ports()
        .iter()
        .filter_map(|p| output.port_name(p).ok())
        .collect()
}

#[tauri::command]
pub fn midi_list_outputs() -> Vec<String> {
    list_outputs()
}

#[tauri::command]
pub async fn midi_connect(app: AppHandle, device_id: String) -> Result<Value, String> {
    let result = launchpad_connect(app.clone(), Some(device_id), None).await?;
    Ok(result)
}

fn pads_to_updates(pads: &[Value]) -> Vec<LedUpdate> {
    pads.iter()
        .filter_map(|pad| {
            let led = pad["note"].as_u64()? as u8;
            let r = pad["r"].as_u64().unwrap_or(0) as u8;
            let g = pad["g"].as_u64().unwrap_or(0) as u8;
            let b = pad["b"].as_u64().unwrap_or(0) as u8;
            Some(LedUpdate::new(led, Rgb6::new(r, g, b)))
        })
        .collect()
}

#[tauri::command]
pub fn midi_send_pad_state(app: AppHandle, pads: Vec<Value>) -> Result<(), String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    let active = guard
        .active
        .as_mut()
        .ok_or_else(|| "Not connected".to_string())?;
    let updates = pads_to_updates(&pads);
    let messages = active.profile.encode(&updates);
    if messages.is_empty() {
        return Err(format!(
            "{} has no supported output protocol",
            active.profile.model.label()
        ));
    }
    send_messages(&mut active.conn, &messages)
}

#[tauri::command]
pub fn midi_clear_pads(app: AppHandle) -> Result<(), String> {
    let state = app.state::<Mutex<LaunchpadState>>();
    let mut guard = state.lock().map_err(|_| "launchpad state poisoned")?;
    let active = guard
        .active
        .as_mut()
        .ok_or_else(|| "Not connected".to_string())?;
    let messages = active.profile.clear_basic();
    send_messages(&mut active.conn, &messages)
}

// hot-plug monitor –––––––––––––––––––––––––––––––––––––––––––––––––

fn port_signature() -> String {
    let mut set = BTreeSet::new();
    for name in list_outputs() {
        set.insert(format!("out:{name}"));
    }
    for name in list_inputs() {
        set.insert(format!("in:{name}"));
    }
    set.into_iter().collect::<Vec<_>>().join("|")
}

pub fn spawn_hotplug_monitor(app: AppHandle) {
    thread::spawn(move || {
        let mut last = port_signature();
        loop {
            thread::sleep(HOTPLUG_POLL);
            let current = port_signature();
            if current != last {
                last = current;
                let _ = app.emit("launchpad:devices-changed", ());
            }
            let ports = list_outputs();
            let state = app.state::<Mutex<LaunchpadState>>();
            let Ok(mut guard) = state.lock() else {
                continue;
            };
            if let Some(active) = &guard.active {
                let lost = !ports.iter().any(|p| p == &active.output);
                if lost != guard.active_lost {
                    let lost_output = active.output.clone();
                    guard.active_lost = lost;
                    if lost {
                        let _ = app.emit("launchpad:active-disconnected", lost_output);
                    }
                }
            }
        }
    });
}
