//! src-tauri/src/ambience/clock.rs
//! the Ambience clock

use std::time::{SystemTime, UNIX_EPOCH};

/// current UTC time as unix seconds
pub fn now_utc_unix() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}
