//! src-tauri/src/ambience/grammar.rs
//! the approved structured representation the generative system may output

use serde::{Deserialize, Serialize};

use super::blend::{blend_pixel, BlendMode};
use super::frame::{Frame, Rgba};
use super::mode::RenderCtx;
use super::modes::common::{hash01, smoothstep, unit};
use crate::audio::AudioFeatures;

pub const GRAMMAR_VERSION: u32 = 1;
pub const MAX_LAYERS: usize = 3;
pub const MAX_ANCHORS: u32 = 16;
pub const MAX_SPEED: f32 = 3.0;
pub const MAX_PROGRAM_CHARS: usize = 16_384;

pub const GENERATORS: &[&str] = &[
    "waves",
    "sweeps",
    "pulsing",
    "flow",
    "convergence",
    "distribution",
];
pub const SYMMETRIES: &[&str] = &["none", "mirror_x", "mirror_y", "quad"];
pub const COLOUR_TRANSITIONS: &[&str] = &["cycle", "pulse", "static"];
pub const DISTRIBUTIONS: &[&str] = &["grid", "ring", "scatter"];

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GrammarLayer {
    pub generator: String,
    pub blend: String,
    pub opacity: f32,
    pub speed: f32,
    pub frequency: f32,
    pub intensity: f32,
    pub scale: f32,
    pub direction_deg: f32,
    pub anchors: u32,
    pub distribution: String,
    pub invert: bool,
    pub phase: f32,
    pub movement_amount: f32,
    pub movement_direction: f32,
    pub symmetry: String,
    pub symmetry_amount: f32,
    pub repetition: u32,
    pub sync_amount: f32,
    pub colour_transition: String,
    pub colour_speed: f32,
    pub colour_a: [u8; 3],
    pub colour_b: [u8; 3],
    pub colour_c: [u8; 3],
}

impl GrammarLayer {
    pub fn new(generator: &str) -> Self {
        let (frequency, scale) = match generator {
            "waves" => (2.0, 0.5),
            "sweeps" => (1.0, 0.18),
            "pulsing" => (3.0, 0.22),
            "flow" => (1.6, 0.6),
            "convergence" => (1.0, 0.55),
            "distribution" => (1.0, 0.35),
            _ => (1.5, 0.5),
        };
        Self {
            generator: generator.to_string(),
            blend: "add".to_string(),
            opacity: 0.9,
            speed: 0.6,
            frequency,
            intensity: 1.0,
            scale,
            direction_deg: 0.0,
            anchors: 6,
            distribution: "ring".to_string(),
            invert: false,
            phase: 0.0,
            movement_amount: 0.3,
            movement_direction: 1.0,
            symmetry: "none".to_string(),
            symmetry_amount: 0.0,
            repetition: 1,
            sync_amount: 0.0,
            colour_transition: "cycle".to_string(),
            colour_speed: 0.3,
            colour_a: [10, 40, 63],
            colour_b: [20, 58, 40],
            colour_c: [50, 30, 63],
        }
    }

    fn validate(&self) -> Result<(), String> {
        if !GENERATORS.contains(&self.generator.as_str()) {
            return Err(format!("unknown generator '{}'", self.generator));
        }
        if BlendMode::parse(&self.blend).is_none() {
            return Err(format!("unknown blend '{}'", self.blend));
        }
        if !SYMMETRIES.contains(&self.symmetry.as_str()) {
            return Err(format!("unknown symmetry '{}'", self.symmetry));
        }
        if !COLOUR_TRANSITIONS.contains(&self.colour_transition.as_str()) {
            return Err(format!(
                "unknown colour transition '{}'",
                self.colour_transition
            ));
        }
        if !DISTRIBUTIONS.contains(&self.distribution.as_str()) {
            return Err(format!("unknown distribution '{}'", self.distribution));
        }
        let fields: [(&str, f32, f32, f32); 11] = [
            ("opacity", self.opacity, 0.0, 1.0),
            ("speed", self.speed, 0.0, MAX_SPEED),
            ("frequency", self.frequency, 0.2, 8.0),
            ("intensity", self.intensity, 0.0, 1.5),
            ("scale", self.scale, 0.05, 2.0),
            ("direction_deg", self.direction_deg, -360.0, 360.0),
            ("phase", self.phase, 0.0, 4.0),
            ("movement_amount", self.movement_amount, 0.0, 1.0),
            ("movement_direction", self.movement_direction, -1.0, 1.0),
            ("symmetry_amount", self.symmetry_amount, 0.0, 1.0),
            ("sync_amount", self.sync_amount, 0.0, 1.0),
        ];
        for (name, v, lo, hi) in fields {
            if !v.is_finite() || v < lo || v > hi {
                return Err(format!("{name} {v} outside {lo}..={hi}"));
            }
        }
        if self.colour_speed > 2.0 || self.colour_speed < 0.0 || !self.colour_speed.is_finite() {
            return Err("colour_speed outside 0..=2".into());
        }
        if self.anchors == 0 || self.anchors > MAX_ANCHORS {
            return Err(format!(
                "anchors {} outside 1..={MAX_ANCHORS}",
                self.anchors
            ));
        }
        if self.repetition == 0 || self.repetition > 4 {
            return Err("repetition outside 1..=4".into());
        }
        for c in [self.colour_a, self.colour_b, self.colour_c] {
            if c.iter().any(|v| *v > 63) {
                return Err("palette colours must be RGB63 (0..=63)".into());
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GrammarProgram {
    pub grammar: u32,
    pub name: String,
    pub seed: u64,
    pub layers: Vec<GrammarLayer>,
}

impl GrammarProgram {
    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_default()
    }
    pub fn from_json(text: &str) -> Result<Self, String> {
        if text.chars().count() > MAX_PROGRAM_CHARS {
            return Err(format!("program exceeds {MAX_PROGRAM_CHARS} characters"));
        }
        let p: GrammarProgram =
            serde_json::from_str(text).map_err(|e| format!("not a grammar program: {e}"))?;
        p.validate()?;
        Ok(p)
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.grammar > GRAMMAR_VERSION {
            return Err(format!(
                "program grammar {} is newer than this build ({GRAMMAR_VERSION})",
                self.grammar
            ));
        }
        if self.grammar != GRAMMAR_VERSION {
            return Err(format!("unsupported grammar {}", self.grammar));
        }
        if self.name.trim().is_empty() || self.name.chars().count() > 60 {
            return Err("program needs a name of 1–60 characters".into());
        }
        if self.layers.is_empty() || self.layers.len() > MAX_LAYERS {
            return Err(format!("program needs 1..={MAX_LAYERS} layers"));
        }
        for (i, l) in self.layers.iter().enumerate() {
            l.validate().map_err(|e| format!("layer {}: {e}", i + 1))?;
        }
        Ok(())
    }

    pub fn safe_default() -> Self {
        let mut layer = GrammarLayer::new("waves");
        layer.symmetry = "mirror_x".to_string();
        layer.symmetry_amount = 0.3;
        Self {
            grammar: GRAMMAR_VERSION,
            name: "Generated default".to_string(),
            seed: 0,
            layers: vec![layer],
        }
    }
}

// rendering ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

fn clamp01(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

fn palette(anchors: [Rgba; 3], phase: f32) -> Rgba {
    let p = phase.rem_euclid(1.0) * 3.0;
    let i = (p.floor() as usize) % 3;
    let f = smoothstep(p - p.floor());
    Rgba::lerp(anchors[i], anchors[(i + 1) % 3], f)
}

fn fract(v: f32) -> f32 {
    v - v.floor()
}

fn tri(v: f32) -> f32 {
    let f = fract(v);
    if f < 0.5 {
        f * 2.0
    } else {
        (1.0 - f) * 2.0
    }
}

fn wrap11(v: f32) -> f32 {
    let mut x = (v + 1.0) % 2.0;
    if x < 0.0 {
        x += 2.0;
    }
    x - 1.0
}

/// smooth value noise
fn noise2(x: f32, y: f32, seed: u32) -> f32 {
    let ix = x.floor();
    let iy = y.floor();
    let fx = smoothstep(x - ix);
    let fy = smoothstep(y - iy);
    let a = hash01(ix, iy, seed);
    let b = hash01(ix + 1.0, iy, seed);
    let c = hash01(ix, iy + 1.0, seed);
    let d = hash01(ix + 1.0, iy + 1.0, seed);
    a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

fn gauss(d: f32, width: f32) -> f32 {
    (-(d / width.max(1e-4)).powi(2)).exp()
}

/// anchor positions for the distribution generator
fn distribution_anchors(layer: &GrammarLayer, phase: f32, seed: u32) -> Vec<(f32, f32)> {
    let n = layer.anchors.max(1) as usize;
    match layer.distribution.as_str() {
        "grid" => {
            let cols = (n as f32).sqrt().ceil().max(1.0) as usize;
            let rows = n.div_ceil(cols);
            (0..n)
                .map(|i| {
                    let cx = i % cols;
                    let cy = i / cols;
                    let gx = if cols > 1 {
                        cx as f32 / (cols - 1) as f32 * 1.6 - 0.8
                    } else {
                        0.0
                    };
                    let gy = if rows > 1 {
                        cy as f32 / (rows - 1) as f32 * 1.6 - 0.8
                    } else {
                        0.0
                    };
                    (gx, gy)
                })
                .collect()
        }
        "ring" => (0..n)
            .map(|i| {
                let a = i as f32 / n as f32 * std::f32::consts::TAU + phase * 0.05;
                (a.cos() * 0.65, a.sin() * 0.65)
            })
            .collect(),
        _ => (0..n)
            .map(|i| {
                let a = hash01(i as f32 * 3.7, seed as f32, 91) * 1.7 - 0.85;
                let b = hash01(seed as f32, i as f32 * 5.3, 57) * 1.7 - 0.85;
                (a, b)
            })
            .collect(),
    }
}

fn distribution_field(layer: &GrammarLayer, x: f32, y: f32, anchors: &[(f32, f32)]) -> f32 {
    let width = layer.scale * 0.35;
    anchors
        .iter()
        .map(|(ax, ay)| gauss(((x - ax).powi(2) + (y - ay).powi(2)).sqrt(), width))
        .fold(0.0f32, f32::max)
}

fn generator_field(
    layer: &GrammarLayer,
    x: f32,
    y: f32,
    phase: f32,
    seed: u32,
    anchors: &[(f32, f32)],
) -> f32 {
    let dir = layer.direction_deg.to_radians();
    let proj = x * dir.cos() + y * dir.sin();
    let v = match layer.generator.as_str() {
        "waves" => {
            let s = 0.5 + 0.5 * ((proj * layer.frequency + phase) * std::f32::consts::TAU).sin();
            s.powf(1.4)
        }
        "sweeps" => {
            let u = proj * 0.5 + 0.5;
            let pos = tri(phase * 0.25 + layer.phase);
            gauss(u - pos, layer.scale * 0.4)
        }
        "pulsing" => {
            let r = (x * x + y * y).sqrt();
            let ring = fract(r * layer.frequency * 0.5 - phase);
            gauss(ring - 0.5, layer.scale * 0.35) * 0.85 + gauss(r, 0.25) * 0.4
        }
        "flow" => {
            let f = layer.frequency;
            let n1 = noise2(x * f + phase * 0.7, y * f - phase * 0.4, seed);
            let n2 = noise2(
                x * f * 2.3 - phase * 0.5,
                y * f * 2.3 + phase * 0.6,
                seed + 7,
            );
            clamp01(n1 * 0.7 + n2 * 0.45)
        }
        "convergence" => {
            let ax = 0.45 * (phase * 0.7 + layer.phase * std::f32::consts::TAU).sin();
            let ay = 0.45 * (phase * 0.53 + layer.phase * 4.0).cos();
            let d = ((x - ax).powi(2) + (y - ay).powi(2)).sqrt();
            let f = gauss(d, layer.scale * 0.5);
            if layer.invert {
                1.0 - f
            } else {
                f
            }
        }
        "distribution" => distribution_field(layer, x, y, anchors),
        _ => 0.0,
    };
    clamp01(v)
}

/// applied phase for a layer
fn synced_phase(layer: &GrammarLayer, elapsed: f32, audio: &AudioFeatures) -> f32 {
    let free = elapsed * (0.25 + layer.speed);
    let sync = layer.sync_amount.clamp(0.0, 1.0);
    if sync <= 0.0 {
        return free;
    }
    let bpm = if audio.tempo > 0.02 && audio.pulse > 0.1 {
        55.0 + audio.tempo * 125.0
    } else {
        120.0
    };
    let beat_phase = elapsed * bpm / 60.0 * (0.5 + layer.speed * 0.5);
    let stepped = beat_phase.floor() + smoothstep(fract(beat_phase));
    free * (1.0 - sync) + stepped * sync
}

fn apply_symmetry(frame: &mut Frame, layer: &GrammarLayer) {
    let a = layer.symmetry_amount.clamp(0.0, 1.0);
    if a <= 0.0 || layer.symmetry == "none" {
        return;
    }
    let (w, h) = (frame.width, frame.height);
    let src = frame.clone();
    for y in 0..h {
        for x in 0..w {
            let orig = src.get(x, y);
            let avg = match layer.symmetry.as_str() {
                "mirror_x" => Rgba::lerp(orig, src.get(w - 1 - x, y), 0.5),
                "mirror_y" => Rgba::lerp(orig, src.get(x, h - 1 - y), 0.5),
                "quad" => {
                    let mut acc = orig;
                    acc = Rgba::lerp(acc, src.get(w - 1 - x, y), 0.5);
                    acc = Rgba::lerp(acc, src.get(x, h - 1 - y), 0.5);
                    acc = Rgba::lerp(acc, src.get(w - 1 - x, h - 1 - y), 0.5);
                    acc
                }
                _ => orig,
            };
            frame.set(x, y, Rgba::lerp(orig, avg, a));
        }
    }
}

/// renders a whole grammar program into `out` (existing Frame)
pub fn render_program(
    program: &GrammarProgram,
    ctx: &RenderCtx,
    audio: &AudioFeatures,
    out: &mut Frame,
) {
    let (w, h) = (out.width.max(1), out.height.max(1));
    let elapsed = ctx.elapsed_s as f32;
    for (idx, layer) in program.layers.iter().enumerate() {
        let mut temp = Frame::new(w, h);
        let phase = synced_phase(layer, elapsed, audio);
        let seed = (layer.phase * 97.0) as u32 + idx as u32 * 17 + 3;
        let anchors = [
            Rgba::from_rgb63(layer.colour_a),
            Rgba::from_rgb63(layer.colour_b),
            Rgba::from_rgb63(layer.colour_c),
        ];
        let colour_phase = match layer.colour_transition.as_str() {
            "static" => layer.phase,
            "pulse" => (phase * 0.25).floor() * 0.25,
            _ => elapsed * layer.colour_speed * 0.1,
        };
        let tile = layer.repetition.max(1) as f32;
        let move_angle = elapsed
            * layer.speed
            * layer.movement_amount
            * 0.4
            * if layer.movement_direction < 0.0 {
                -1.0
            } else {
                1.0
            };
        let (sin_a, cos_a) = move_angle.sin_cos();
        // Distribution anchors: once per layer, never per pixel.
        let dist_anchors: Vec<(f32, f32)> = if layer.generator == "distribution" {
            distribution_anchors(layer, phase, seed)
        } else {
            Vec::new()
        };
        for y in 0..h {
            for x in 0..w {
                let (ux, uy) = unit(x, y, w, h);
                let mut cx = ux * 2.0;
                let mut cy = uy * 2.0;
                // repetition tiling of the sampling domain
                if tile > 1.0 {
                    cx = fract((cx + 1.0) * 0.5 * tile) * 2.0 - 1.0;
                    cy = fract((cy + 1.0) * 0.5 * tile) * 2.0 - 1.0;
                }
                // movement: drift (wrapped) + slow rotation
                let drift =
                    layer.movement_direction * elapsed * layer.speed * layer.movement_amount * 0.08;
                let dx = wrap11(cx + drift);
                let dy = wrap11(cy + drift * 0.6);
                let rx = dx * cos_a - dy * sin_a;
                let ry = dx * sin_a + dy * cos_a;
                let field = generator_field(layer, rx, ry, phase, seed, &dist_anchors);
                let col = palette(anchors, field * 0.75 + colour_phase);
                temp.set(
                    x,
                    y,
                    Rgba::new(col.r, col.g, col.b, clamp01(field * layer.intensity)),
                );
            }
        }
        apply_symmetry(&mut temp, layer);
        let blend = BlendMode::parse(&layer.blend).unwrap_or(BlendMode::Normal);
        for (dst, src) in out.pixels_mut().iter_mut().zip(temp.pixels()) {
            *dst = blend_pixel(blend, *dst, *src, layer.opacity);
        }
    }
}
