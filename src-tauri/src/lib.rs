// The cocoa `msg_send!`/`class!` macros expand to `cfg(cargo-clippy)`
// checks that rustc flags as unexpected in this crate.
#![allow(unexpected_cfgs)]

use tauri::Emitter;
use tauri::Manager;
use tauri::WindowEvent;

mod ambience;

mod audio;
mod model_registry;

mod airbot_external;
mod airbot_forward;
mod airbot_keychain;
mod airbot_transport;
mod kinetic_live;
mod launchpad;
mod llama_chat;
mod llama_download;
mod llama_server;

mod bridge_server;

mod haptics;
mod touchbar;
mod vlp_wgpu;

use std::sync::atomic::{AtomicBool, Ordering};

static QUITTING: AtomicBool = AtomicBool::new(false);

// an .alx file handed to the app by the OS before the frontend was ready to
// listen for app:open-project (cold launch, Finder double-click, etc.)
pub struct PendingOpenFile(std::sync::Mutex<Option<String>>);

#[tauri::command]
fn take_pending_open_file(state: tauri::State<'_, PendingOpenFile>) -> Option<String> {
    state.0.lock().ok().and_then(|mut pending| pending.take())
}

mod airbot_disk;
mod hardware;

use std::net::UdpSocket;

fn osc_string(value: &str) -> Vec<u8> {
    let mut bytes = value.as_bytes().to_vec();
    bytes.push(0);
    while bytes.len() % 4 != 0 {
        bytes.push(0);
    }
    bytes
}

fn build_gradient_message(index: i32, value: i32) -> Vec<u8> {
    let mut packet = Vec::new();
    packet.extend_from_slice(&osc_string("/loadednewgrad"));
    packet.extend_from_slice(&osc_string(",ii"));
    packet.extend_from_slice(&index.to_be_bytes());
    packet.extend_from_slice(&value.to_be_bytes());
    packet
}

#[tauri::command]
fn send_gradient(stops: Vec<i32>) -> Result<(), String> {
    if stops.is_empty() {
        return Err("Gradient must contain at least one stop".to_string());
    }
    if stops.len() > 16 {
        return Err(format!(
            "Gradient must have a maximum of 16 gradient stops, got {}",
            stops.len()
        ));
    }
    for (i, &value) in stops.iter().enumerate() {
        if !(0..=127).contains(&value) {
            return Err(format!(
                "Invalid palette value at stop {}: {}. Expected 0..127.",
                i, value
            ));
        }
    }

    let socket =
        UdpSocket::bind("127.0.0.1:0").map_err(|e| format!("Failed to create UDP socket: {e}"))?;
    const SEND_ADDR: &str = "127.0.0.1:9001";

    let mut stages = [0i32; 16];
    for (i, &value) in stops.iter().enumerate() {
        stages[i] = value;
    }

    for (index, &value) in stages.iter().enumerate() {
        let packet = build_gradient_message(index as i32, value);
        socket
            .send_to(&packet, SEND_ADDR)
            .map_err(|e| format!("Failed to send gradient stage {}: {}", index, e))?;
    }

    let length_packet = build_gradient_message(16, stops.len() as i32);
    socket
        .send_to(&length_packet, SEND_ADDR)
        .map_err(|e| format!("Failed to send gradient length: {e}"))?;

    Ok(())
}

#[tauri::command]
fn confirm_quit(app: tauri::AppHandle) {
    QUITTING.store(true, Ordering::SeqCst);

    if let Some(state) = app.try_state::<std::sync::Mutex<llama_server::LlamaServerState>>() {
        if let Ok(mut guard) = state.lock() {
            if guard.has_child() {
                guard.stop();
            }
        }
    }

    ambience::commands::shutdown_on_exit(&app);
    if let Some(audio) = app.try_state::<audio::AudioService>() {
        audio.stop();
    }
}

#[tauri::command]
fn check_vibrancy() -> bool {
    #[cfg(target_os = "macos")]
    {
        true
    }
    #[cfg(target_os = "windows")]
    {
        true
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        false
    }
}

#[cfg(target_os = "macos")]
use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};

#[cfg(target_os = "windows")]
use window_vibrancy::apply_mica;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(std::sync::Mutex::new(
            launchpad::commands::LaunchpadState::default(),
        ))
        .manage(audio::AudioService::new())
        .manage(kinetic_live::init_state())
        .manage(std::sync::Mutex::new(kinetic_live::KineticInputState::new()))
        .manage(llama_server::init_state())
        .manage(llama_chat::init_abort_registry())
        .manage(bridge_server::init_state())
        .manage(PendingOpenFile(std::sync::Mutex::new(None)))
        .manage(vlp_wgpu::VlpState::new())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_drpc::init())
        .setup(|app| {
            let window = app
                .get_webview_window("main")
                .ok_or_else(|| -> Box<dyn std::error::Error> { "main window not found".into() })?;

            // background thread: detects a live-connected device's port
            // vanishing (unplugged) even when nothing is actively being
            // sent to it
            kinetic_live::spawn_port_poll(app.handle().clone());
            launchpad::commands::spawn_hotplug_monitor(app.handle().clone());

            // start the local AeroFlux bridge listener at launch so the M4L
            // device can connect even while the webview is still booting
            let bridge_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(err) = bridge_server::start(&bridge_handle).await {
                    eprintln!("bridge: auto-start failed: {err}");
                }
            });

            // support opening an .alx project passed as a CLI argument
            if let Some(path) = std::env::args()
                .skip(1)
                .find(|arg| arg.to_ascii_lowercase().ends_with(".alx"))
            {
                if let Ok(mut pending) = app.state::<PendingOpenFile>().0.lock() {
                    *pending = Some(path);
                }
            }

            // warm the VirtualLP wgpu renderer up front
            {
                let vlp_state = app
                    .state::<std::sync::Arc<vlp_wgpu::VlpState>>()
                    .inner()
                    .clone();
                let _warmup_handle =
                    tauri::async_runtime::spawn(async move { vlp_state.warmup().await });
            }

            let dir = app.path().app_data_dir()?;
            app.manage(ambience::commands::load(dir));
            ambience::commands::sync_perception_profile(app.handle());
            model_registry::sync_calibration(app.handle());

            #[cfg(target_os = "macos")]
            {
                let window_for_event = window.clone();
                window.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        if QUITTING.load(Ordering::SeqCst) {
                            return;
                        }
                        api.prevent_close();
                        let _ = window_for_event.hide();
                    }
                });

                let result = apply_vibrancy(&window, NSVisualEffectMaterial::HudWindow, None, None);
                if result.is_err() {
                    eprintln!("Vibrancy not available: {:?}", result);
                }
            }

            #[cfg(target_os = "windows")]
            {
                let _ = apply_mica(&window, Some(true));
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            confirm_quit,
            check_vibrancy,
            launchpad::commands::midi_list_devices,
            launchpad::commands::midi_connect,
            launchpad::commands::midi_send_pad_state,
            launchpad::commands::midi_clear_pads,
            launchpad::commands::midi_list_outputs,
            launchpad::commands::launchpad_scan_devices,
            launchpad::commands::launchpad_status,
            launchpad::commands::launchpad_connect,
            launchpad::commands::launchpad_disconnect,
            launchpad::commands::launchpad_set_model,
            launchpad::commands::launchpad_set_firmware,
            launchpad::commands::launchpad_set_endpoint,
            launchpad::commands::launchpad_output_test,
            launchpad::commands::launchpad_clear_leds,
            launchpad::commands::launchpad_set_programmer_mode,
            launchpad::commands::launchpad_diagnostics_text,
            audio::capture::audio_list_inputs,
            audio::capture::audio_start,
            audio::capture::audio_stop,
            audio::capture::audio_status,
            audio::capture::audio_features,
            audio::capture::audio_snapshot,
            audio::capture::audio_measured,
            audio::capture::audio_perception,
            audio::capture::audio_set_input_gain,
            audio::capture::audio_feature_schema,
            ambience::commands::ambience_status,
            ambience::commands::ambience_unlock,
            ambience::commands::ambience_list_outputs,
            ambience::commands::ambience_attach_device,
            ambience::commands::ambience_detach_device,
            ambience::commands::ambience_handover_device,
            ambience::commands::ambience_stage_update_placement,
            ambience::commands::ambience_stage_reorder,
            ambience::commands::ambience_stage_reset_layout,
            ambience::commands::ambience_stage_set_io,
            ambience::commands::ambience_rebind_device,
            ambience::commands::ambience_add_layer,
            ambience::commands::ambience_duplicate_layer,
            ambience::commands::ambience_remove_layer,
            ambience::commands::ambience_move_layer,
            ambience::commands::ambience_set_layer,
            ambience::commands::ambience_start,
            ambience::commands::ambience_stop,
            ambience::commands::ambience_scene_text,
            ambience::commands::ambience_load_scene,
            ambience::commands::ambience_list_scenes,
            ambience::commands::ambience_load_starter,
            ambience::commands::ambience_palette_json,
            ambience::commands::ambience_set_palette_json,
            ambience::commands::ambience_day_strip,
            ambience::commands::ambience_mapping_status,
            ambience::commands::ambience_mapping_set_enabled,
            ambience::commands::ambience_mapping_load_preset,
            ambience::commands::ambience_mapping_text,
            ambience::commands::ambience_mapping_save,
            ambience::commands::ambience_generative_status,
            ambience::commands::ambience_generative_set_enabled,
            ambience::commands::ambience_generative_generate,
            ambience::commands::ambience_generated_reject,
            ambience::commands::ambience_generated_preview,
            ambience::commands::ambience_generated_add_layer,
            ambience::commands::ambience_personalisation_status,
            ambience::commands::ambience_learning_set_enabled,
            ambience::commands::ambience_example_add,
            ambience::commands::ambience_example_remove,
            ambience::commands::ambience_examples_clear,
            ambience::commands::ambience_personalisation_train,
            ambience::commands::ambience_personalisation_revert,
            ambience::commands::ambience_personalisation_clear_profile,
            ambience::commands::ambience_personalisation_bundle_text,
            ambience::commands::ambience_personalisation_import,
            ambience::commands::ambience_profile_preview,
            ambience::commands::ambience_profile_import,
            ambience::commands::ambience_profile_export,
            ambience::commands::ambience_profile_set_enabled,
            ambience::commands::ambience_profile_set_weight,
            ambience::commands::ambience_profile_remove,
            model_registry::models_status,
            model_registry::models_download,
            model_registry::models_remove,
            ambience::commands::ambience_spatial_set_enabled,
            kinetic_live::kinetic_live_connect,
            kinetic_live::kinetic_live_push_batch,
            kinetic_live::kinetic_live_set_quantize,
            kinetic_live::kinetic_live_disconnect,
            kinetic_live::midi_list_inputs,
            kinetic_live::kinetic_input_connect,
            kinetic_live::kinetic_input_disconnect,
            hardware::get_hardware_info,
            llama_server::llama_start_server,
            llama_server::llama_stop_server,
            llama_server::llama_server_status,
            llama_download::download_llama_binary,
            llama_download::download_llama_model,
            llama_download::get_llama_paths,
            llama_download::delete_llama_model,
            llama_chat::llama_generate,
            llama_chat::llama_abort_generation,
            airbot_transport::airbot_chat,
            airbot_external::airbot_external_request,
            airbot_keychain::set_airbot_api_key,
            airbot_keychain::delete_airbot_api_key,
            airbot_keychain::airbot_api_key_status,
            airbot_external::airbot_external_stream,
            bridge_server::bridge_start,
            bridge_server::bridge_stop,
            bridge_server::bridge_send,
            take_pending_open_file,
            haptics::haptic_fire,
            haptics::haptics_available,
            touchbar::touchbar_set,
            touchbar::touchbar_update,
            touchbar::touchbar_available,
            vlp_wgpu::vlp_render_frames,
            vlp_wgpu::vlp_dispose,
            send_gradient,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| match event {
            tauri::RunEvent::ExitRequested { api, .. } => {
                if QUITTING.load(Ordering::SeqCst) {
                    return;
                }
                api.prevent_exit();
                let _ = app_handle.emit("app:exit-requested", ());
            }
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
            tauri::RunEvent::Opened { urls } => {
                if let Some(path) = urls.into_iter().find_map(|url| {
                    let path = url.to_file_path().ok()?;
                    let is_project = path
                        .extension()
                        .is_some_and(|ext| ext.eq_ignore_ascii_case("alx"));
                    is_project.then(|| path.to_string_lossy().into_owned())
                }) {
                    if let Some(state) = app_handle.try_state::<PendingOpenFile>() {
                        if let Ok(mut pending) = state.0.lock() {
                            *pending = Some(path.clone());
                        }
                    }
                    let _ = app_handle.emit("app:open-project", path);
                    if let Some(window) = app_handle.get_webview_window("main") {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => {
                if let Some(window) = app_handle.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            _ => {}
        });
}
