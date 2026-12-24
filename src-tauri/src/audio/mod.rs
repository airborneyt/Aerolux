//! src-tauri/src/audio/mod.rs
//! shared audio acquisition

pub mod analyser;
pub mod capture;
pub mod measured;
pub mod perception;
pub mod personalisation;

pub use analyser::{AudioFeatures, BANDS};
pub use capture::AudioService;
