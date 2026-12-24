//! src-tauri/src/ambience/palette/doc.rs
//! palette documents: import and export format

use serde::{Deserialize, Serialize};

use super::ramp::{Ramp, Stop};
use crate::ambience::solar::palette::{Keyframe, SkyPalette};

pub const PALETTE_VERSION: u32 = 1;
const MAX_NAME_CHARS: usize = 60;

#[derive(Clone, Debug, PartialEq)]
pub enum PaletteBody {
    Sky(Vec<Keyframe>),
    Ramp(Vec<Stop>),
}

#[derive(Clone, Debug, PartialEq)]
pub struct PaletteDoc {
    pub name: String,
    pub body: PaletteBody,
}

#[derive(Serialize, Deserialize)]
struct FileKeyframe {
    elevation: f32,
    zenith: [u8; 3],
    horizon: [u8; 3],
}

#[derive(Serialize, Deserialize)]
struct FileStop {
    position: f32,
    colour: [u8; 3],
}

#[derive(Serialize, Deserialize)]
struct PaletteFile {
    ambience_palette: u32,
    name: String,
    kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    keyframes: Option<Vec<FileKeyframe>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    stops: Option<Vec<FileStop>>,
}

fn clean_name(name: &str) -> String {
    let trimmed: String = name.trim().chars().take(MAX_NAME_CHARS).collect();
    if trimmed.is_empty() {
        "Untitled".into()
    } else {
        trimmed
    }
}

impl PaletteDoc {
    pub fn sky(name: &str, keyframes: Vec<Keyframe>) -> Self {
        Self {
            name: clean_name(name),
            body: PaletteBody::Sky(keyframes),
        }
    }

    pub fn to_json(&self) -> String {
        let file = match &self.body {
            PaletteBody::Sky(keys) => PaletteFile {
                ambience_palette: PALETTE_VERSION,
                name: self.name.clone(),
                kind: "sky".into(),
                keyframes: Some(
                    keys.iter()
                        .map(|k| FileKeyframe {
                            elevation: k.elevation_deg,
                            zenith: k.zenith,
                            horizon: k.horizon,
                        })
                        .collect(),
                ),
                stops: None,
            },
            PaletteBody::Ramp(stops) => PaletteFile {
                ambience_palette: PALETTE_VERSION,
                name: self.name.clone(),
                kind: "ramp".into(),
                keyframes: None,
                stops: Some(
                    stops
                        .iter()
                        .map(|s| FileStop {
                            position: s.position,
                            colour: s.colour,
                        })
                        .collect(),
                ),
            },
        };
        serde_json::to_string_pretty(&file).unwrap_or_default()
    }

    /// parse and validate
    pub fn from_json(text: &str) -> Result<Self, String> {
        let file: PaletteFile =
            serde_json::from_str(text).map_err(|e| format!("not an Ambience palette: {e}"))?;
        if file.ambience_palette > PALETTE_VERSION {
            return Err(format!(
                "this palette was saved by a newer Ambience (format {}); this build reads format {PALETTE_VERSION}",
                file.ambience_palette
            ));
        }
        if file.ambience_palette != PALETTE_VERSION {
            return Err(format!(
                "unsupported palette format {}",
                file.ambience_palette
            ));
        }
        let name = clean_name(&file.name);
        match file.kind.as_str() {
            "sky" => {
                let keys = file.keyframes.ok_or("a sky palette needs keyframes")?;
                let keys: Vec<Keyframe> = keys
                    .into_iter()
                    .map(|k| Keyframe {
                        elevation_deg: k.elevation,
                        zenith: k.zenith,
                        horizon: k.horizon,
                    })
                    .collect();
                let palette = SkyPalette::new(keys)?;
                Ok(Self {
                    name,
                    body: PaletteBody::Sky(palette.keyframes().to_vec()),
                })
            }
            "ramp" => {
                let stops = file.stops.ok_or("a ramp palette needs stops")?;
                let stops: Vec<Stop> = stops
                    .into_iter()
                    .map(|s| Stop {
                        position: s.position,
                        colour: s.colour,
                    })
                    .collect();
                let ramp = Ramp::new(stops)?;
                Ok(Self {
                    name,
                    body: PaletteBody::Ramp(ramp.stops().to_vec()),
                })
            }
            other => Err(format!("unknown palette kind '{other}'")),
        }
    }
}
