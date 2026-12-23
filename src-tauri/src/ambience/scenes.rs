// src-tauri/src/ambience/scenes.rs
//! built-in starter scenes

use std::collections::BTreeMap;

use serde_json::{json, Value};

use super::scene::{LayerDoc, SceneDoc, SCENE_VERSION};

#[derive(Clone, Debug)]
pub struct StarterScene {
    pub id: &'static str,
    pub label: &'static str,
    pub description: &'static str,
    pub scene: SceneDoc,
}

fn layer(id: &str, mode: &str, blend: &str, opacity: f32, params: &[(&str, Value)]) -> LayerDoc {
    LayerDoc {
        id: id.to_string(),
        mode: mode.to_string(),
        mode_version: 1,
        blend: blend.to_string(),
        opacity,
        enabled: true,
        params: params
            .iter()
            .map(|(key, value)| ((*key).to_string(), value.clone()))
            .collect::<BTreeMap<_, _>>(),
    }
}

fn scene(layers: Vec<LayerDoc>) -> SceneDoc {
    SceneDoc {
        ambience_scene: SCENE_VERSION,
        layers,
    }
}

/// every scene offered in the "Start from" picker, in display order
pub fn builtin() -> Vec<StarterScene> {
    vec![
        StarterScene {
            id: "morning-mist",
            label: "Morning Mist",
            description: "Cool teal and pale blue, drifting very slowly.",
            scene: scene(vec![layer(
                "layer-1",
                "flowing",
                "normal",
                1.0,
                &[
                    ("colour_a", json!([8, 40, 45])),
                    ("colour_b", json!([20, 34, 58])),
                    ("colour_c", json!([48, 58, 63])),
                    ("speed", json!(0.025)),
                    ("detail", json!(1.35)),
                    ("warp", json!(0.35)),
                    ("brightness", json!(0.75)),
                ],
            )]),
        },
        StarterScene {
            id: "aurora",
            label: "Aurora",
            description: "Deep night sky under drifting green and violet curtains.",
            scene: scene(vec![
                layer(
                    "layer-1",
                    "solid",
                    "normal",
                    1.0,
                    &[
                        ("colour_a", json!([1, 2, 9])),
                        ("shape", json!("solid")),
                        ("brightness", json!(1.0)),
                    ],
                ),
                layer(
                    "layer-2",
                    "aurora",
                    "screen",
                    1.0,
                    &[
                        ("colour_a", json!([8, 58, 38])),
                        ("colour_b", json!([30, 16, 60])),
                        ("colour_c", json!([6, 32, 52])),
                        ("bands", json!(3.0)),
                        ("speed", json!(0.14)),
                        ("width", json!(0.22)),
                        ("brightness", json!(0.9)),
                    ],
                ),
            ]),
        },
        StarterScene {
            id: "hearth",
            label: "Hearth",
            description: "A slow amber breath over a low ember base.",
            scene: scene(vec![
                layer(
                    "layer-1",
                    "solid",
                    "normal",
                    1.0,
                    &[
                        ("colour_a", json!([9, 3, 1])),
                        ("shape", json!("solid")),
                        ("brightness", json!(1.0)),
                    ],
                ),
                layer(
                    "layer-2",
                    "breathing",
                    "screen",
                    1.0,
                    &[
                        ("colour", json!([63, 30, 8])),
                        ("period_s", json!(9.0)),
                        ("min_brightness", json!(0.18)),
                        ("max_brightness", json!(0.85)),
                        ("brightness", json!(1.0)),
                    ],
                ),
            ]),
        },
        StarterScene {
            id: "deep-ocean",
            label: "Deep Ocean",
            description: "Restrained blue-green movement, like light under water.",
            scene: scene(vec![layer(
                "layer-1",
                "flowing",
                "normal",
                1.0,
                &[
                    ("colour_a", json!([2, 18, 30])),
                    ("colour_b", json!([4, 40, 44])),
                    ("colour_c", json!([1, 10, 34])),
                    ("speed", json!(0.035)),
                    ("detail", json!(0.8)),
                    ("warp", json!(0.6)),
                    ("brightness", json!(0.68)),
                ],
            )]),
        },
        StarterScene {
            id: "solar-song",
            label: "Solar Song",
            description: "Solar Sky with a translucent wash above it.",
            scene: scene(vec![
                layer(
                    "layer-1",
                    "solar",
                    "normal",
                    1.0,
                    &[
                        ("latitude", json!(35.6762)),
                        ("longitude", json!(139.6503)),
                        ("night_mode", json!("dim")),
                        ("brightness", json!(0.9)),
                    ],
                ),
                layer(
                    "layer-2",
                    "flowing",
                    "screen",
                    0.35,
                    &[
                        ("colour_a", json!([50, 24, 63])),
                        ("colour_b", json!([12, 34, 60])),
                        ("colour_c", json!([63, 48, 18])),
                        ("speed", json!(0.04)),
                        ("warp", json!(0.7)),
                        ("brightness", json!(1.0)),
                    ],
                ),
            ]),
        },
        StarterScene {
            id: "starry-night",
            label: "Starry Night",
            description: "A dark base under a quiet, twinkling starfield.",
            scene: scene(vec![
                layer(
                    "layer-1",
                    "solid",
                    "normal",
                    1.0,
                    &[
                        ("colour_a", json!([1, 2, 8])),
                        ("shape", json!("solid")),
                        ("brightness", json!(1.0)),
                    ],
                ),
                layer(
                    "layer-2",
                    "starfield",
                    "screen",
                    1.0,
                    &[
                        ("colour", json!([60, 56, 48])),
                        ("density", json!(0.3)),
                        ("speed", json!(0.3)),
                        ("brightness", json!(1.0)),
                    ],
                ),
            ]),
        },
        StarterScene {
            id: "listening-room",
            label: "Listening Room",
            description: "Song Mood on a chosen input, calm blue to warm gold.",
            scene: scene(vec![layer(
                "layer-1",
                "song",
                "normal",
                1.0,
                &[
                    ("colour_low", json!([8, 24, 63])),
                    ("colour_mid", json!([63, 20, 36])),
                    ("colour_high", json!([63, 54, 18])),
                    ("colour_speed", json!(0.07)),
                    ("drift", json!(0.4)),
                    ("flow_speed", json!(0.35)),
                    ("turbulence", json!(0.4)),
                    ("sensitivity", json!(1.1)),
                    ("beat_power", json!(0.75)),
                    ("band_width", json!(0.16)),
                    ("idle_glow", json!(0.06)),
                    ("brightness", json!(1.0)),
                ],
            )]),
        },
    ]
}

pub fn find(id: &str) -> Option<StarterScene> {
    builtin().into_iter().find(|s| s.id == id)
}
