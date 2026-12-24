// src-tauri/src/launchpad/mod.rs
//! central Launchpad device layer

pub mod commands;
pub mod firmware;
pub mod inquiry;
pub mod model;
pub mod profile;
pub mod protocol;

pub use firmware::Firmware;
pub use model::LaunchpadModel;
pub use profile::DeviceProfile;
pub use protocol::{LedUpdate, Rgb6};
