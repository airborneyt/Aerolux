//! src-tauri/src/ambience/midir_sink.rs
//! midir adapter

use super::output::FrameSink;
use midir::{MidiOutput, MidiOutputConnection};

pub struct MidirSink {
    conn: MidiOutputConnection,
}

impl FrameSink for MidirSink {
    fn send(&mut self, message: &[u8]) -> Result<(), String> {
        self.conn.send(message).map_err(|e| e.to_string())
    }
}

/// lists output port names
pub fn list_outputs() -> Vec<String> {
    match MidiOutput::new("aerolux-ambience-enum") {
        Ok(out) => out
            .ports()
            .iter()
            .filter_map(|p| out.port_name(p).ok())
            .collect(),
        Err(_) => Vec::new(),
    }
}

/// opens an output by port name
pub fn open(port_name: &str) -> Result<MidirSink, String> {
    let out = MidiOutput::new("aerolux-ambience").map_err(|e| e.to_string())?;
    let port = out
        .ports()
        .into_iter()
        .find(|p| out.port_name(p).ok().as_deref() == Some(port_name))
        .ok_or_else(|| format!("output port '{port_name}' not found"))?;
    let conn = out
        .connect(&port, "aerolux-ambience-out")
        .map_err(|e| e.to_string())?;
    Ok(MidirSink { conn })
}
