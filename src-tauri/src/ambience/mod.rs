//! src-tauri/src/ambience/mod.rs
//! Ambience: the ambient-lighting runtime
//!
//! layering, bottom to top:
//!   frame / blend / compositor  -> pixels
//!   mode / modes                -> generators
//!   sysex                       -> device protocol
//!   arbiter                     -> who may drive which device
//!   output                      -> per-device writers (the Device Output Service)
//!   engine                      -> session lifecycle, fades, layer stack
//!   settings                    -> unlock state and the secret code

pub mod commands;
pub mod midir_sink;

pub mod arbiter;
pub mod blend;
pub mod clock;
pub mod compositor;
pub mod engine;
pub mod frame;
pub mod generation;
pub mod grammar;
pub mod intention;
pub mod mapping;
pub mod mode;
pub mod modes;
pub mod output;
pub mod palette;
pub mod personalisation;
pub mod scene;
pub mod scenes;
pub mod settings;
pub mod solar;
pub mod stage;
pub mod sysex;

/// owner identifier Ambience presents to the arbiter
pub const RUNTIME_ID: &str = "ambience";
