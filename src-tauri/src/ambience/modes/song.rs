//! src-tauri/src/ambience/modes/song.rs
//! music-reactive lighting with separated elements and eight distinct effects

use std::f32::consts::{FRAC_1_SQRT_2, TAU};

use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};
use crate::audio::{AudioFeatures, BANDS};

use super::common::{colour_spec, hash01, number_spec, smoothstep, unit};

pub const ID: &str = "song";

const SPARK_ANCHORS: [(f32, f32); BANDS] = [
    (-0.39, -0.30),
    (-0.13, -0.30),
    (0.13, -0.30),
    (0.39, -0.30),
    (-0.39, 0.00),
    (-0.13, 0.00),
    (0.13, 0.00),
    (0.39, 0.00),
    (-0.39, 0.30),
    (-0.13, 0.30),
    (0.13, 0.30),
    (0.39, 0.30),
];

#[derive(Clone, Copy, Default)]
struct Light {
    r: f32,
    g: f32,
    b: f32,
}

impl Light {
    fn add(&mut self, colour: Rgba, amount: f32) {
        if amount <= 0.0 {
            return;
        }
        self.r += colour.r * amount;
        self.g += colour.g * amount;
        self.b += colour.b * amount;
    }

    fn pixel(self) -> Rgba {
        Rgba::new(
            self.r.clamp(0.0, 1.0),
            self.g.clamp(0.0, 1.0),
            self.b.clamp(0.0, 1.0),
            1.0,
        )
    }
}

fn palette(anchors: [Rgba; 3], phase: f32) -> Rgba {
    let p = phase.rem_euclid(1.0) * 3.0;
    let i = (p.floor() as usize) % 3;
    let f = smoothstep(p - p.floor());
    Rgba::lerp(anchors[i], anchors[(i + 1) % 3], f)
}

fn inside(edge: f32, r: f32, width: f32) -> f32 {
    smoothstep((edge - r) / width.max(1e-4))
}

fn sector_sample(values: &[f32; BANDS], pos: f32) -> f32 {
    let x = pos.rem_euclid(BANDS as f32);
    let i = x.floor() as usize;
    let f = x - x.floor();
    values[i] * (1.0 - f) + values[(i + 1) % BANDS] * f
}

fn sector_gap(pos: f32) -> f32 {
    let d = (pos - pos.round()).abs();
    0.30 + 0.70 * smoothstep((0.44 - d) / 0.16)
}

fn turn_distance(a: f32, b: f32) -> f32 {
    let d = (a - b).rem_euclid(1.0);
    if d > 0.5 {
        1.0 - d
    } else {
        d
    }
}

fn range_peak(values: &[f32; BANDS], range: std::ops::Range<usize>) -> f32 {
    values[range].iter().copied().fold(0.0f32, f32::max)
}

fn blob(distance: f32, width: f32) -> f32 {
    (-(distance / width.max(1e-4)).powi(2)).exp()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Variant {
    Bars,
    Blobs,
    Rings,
    Spokes,
    Sparks,
    Tide,
    Orbit,
    Terrain,
}

impl Variant {
    const OPTIONS: &'static [&'static str] = &[
        "bars", "blobs", "rings", "spokes", "sparks", "tide", "orbit", "terrain",
    ];

    fn parse(value: &str) -> Option<Self> {
        match value {
            "bars" => Some(Self::Bars),
            "blobs" => Some(Self::Blobs),
            "rings" => Some(Self::Rings),
            "spokes" => Some(Self::Spokes),
            "sparks" => Some(Self::Sparks),
            "tide" => Some(Self::Tide),
            "orbit" => Some(Self::Orbit),
            "terrain" => Some(Self::Terrain),
            "bloom" | "pulse" => Some(Self::Rings),
            "flow" => Some(Self::Spokes),
            "lattice" => Some(Self::Sparks),
            _ => None,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Bars => "bars",
            Self::Blobs => "blobs",
            Self::Rings => "rings",
            Self::Spokes => "spokes",
            Self::Sparks => "sparks",
            Self::Tide => "tide",
            Self::Orbit => "orbit",
            Self::Terrain => "terrain",
        }
    }
}

#[derive(Clone, Copy, Debug, Default)]
struct FieldState {
    energy: f32,
    motion: f32,
    hue: f32,
    surge: f32,
    pulse: f32,
    pan: f32,
    motion_phase: f32,
    last_t: Option<f32>,
}

struct Look {
    t: f32,
    active: bool,
    level: f32,
    bass: f32,
    drums: f32,
    vocals: f32,
    high: f32,
    kick: f32,
    snare: f32,
    hat: f32,
    pluck: f32,
    bands: [f32; BANDS],
    onsets: [f32; BANDS],
    tempo: f32,
    motion: f32,
    surge: f32,
    pulse: f32,
    transition: f32,
    punch: f32,
    width: f32,
    flatness: f32,
    echo: f32,
    motion_t: f32,
    pan_shift: f32,
    anchors: [Rgba; 3],
    phase: f32,
    heart_colour: Rgba,
    crown_colour: Rgba,
    vocal_colour: Rgba,
    drum_colour: Rgba,
}

pub struct SongMood {
    colour_low: [u8; 3],
    colour_mid: [u8; 3],
    colour_high: [u8; 3],
    variant: Variant,
    sensitivity: f32,
    beat_power: f32,
    drum_response: f32,
    vocal_response: f32,
    colour_speed: f32,
    drift: f32,
    flow_speed: f32,
    turbulence: f32,
    band_width: f32,
    pan_spread: f32,
    trail: f32,
    idle_glow: f32,
    brightness: f32,
    field: FieldState,
    afterimage: Vec<Rgba>,
}

impl Default for SongMood {
    fn default() -> Self {
        Self {
            colour_low: [10, 26, 63],
            colour_mid: [63, 16, 44],
            colour_high: [63, 50, 14],
            variant: Variant::Blobs,
            sensitivity: 1.0,
            beat_power: 0.7,
            drum_response: 1.0,
            vocal_response: 1.0,
            colour_speed: 0.09,
            drift: 0.45,
            flow_speed: 0.35,
            turbulence: 0.35,
            band_width: 0.16,
            pan_spread: 0.6,
            trail: 0.12,
            idle_glow: 0.055,
            brightness: 1.0,
            field: FieldState::default(),
            afterimage: Vec::new(),
        }
    }
}

impl SongMood {
    fn scaled(&self, v: f32) -> f32 {
        (v * self.sensitivity).clamp(0.0, 1.0)
    }

    fn advance(&mut self, t: f32, audio: &AudioFeatures, speed_mul: f32) -> FieldState {
        let active = audio.active && audio.level > 0.01;
        let reset = self.field.last_t.map_or(true, |prev| t < prev);
        let dt = match self.field.last_t {
            Some(prev) if t > prev => (t - prev).min(0.25),
            Some(_) => 1.0 / 60.0,
            None => 0.0,
        };
        self.field.last_t = Some(t);

        let energy_t = if active {
            (audio.level * 0.66
                + audio.flux * 0.14
                + audio.beat * 0.10
                + (audio.bass + audio.drums) * 0.10)
                .clamp(0.0, 1.0)
        } else {
            0.0
        };
        let motion_t = if active {
            (0.12
                + audio.tempo * 0.48
                + audio.pulse * 0.38
                + audio.flux * 0.40
                + audio.drums * 0.18)
                .min(1.0)
        } else {
            0.0
        };
        let hue_t = audio.centroid * 0.50
            + audio.flatness * 0.15
            + audio.spread * 0.12
            + audio.vocals * 0.10
            + (audio.warmth - 0.5) * 0.28;
        let surge_t = if active {
            ((audio.level - audio.swell) * 3.0 + (audio.range - 0.5) * 0.6 + 0.5).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let pulse_t = if active { audio.pulse } else { 0.0 };
        let pan_t = if active { audio.pan } else { 0.5 };

        if reset {
            self.field.energy = energy_t;
            self.field.motion = motion_t;
            self.field.hue = hue_t;
            self.field.surge = surge_t;
            self.field.pulse = pulse_t;
            self.field.pan = pan_t;
            self.field.motion_phase = t * speed_mul;
        } else if dt > 0.0 {
            self.field.motion_phase += dt * speed_mul;
            let ease =
                |cur: f32, target: f32, tau: f32| cur + (target - cur) * (1.0 - (-dt / tau).exp());
            self.field.energy = ease(self.field.energy, energy_t, 0.16);
            self.field.motion = ease(self.field.motion, motion_t, 0.45);
            self.field.hue = ease(self.field.hue, hue_t, 0.40);
            self.field.surge = ease(self.field.surge, surge_t, 0.22);
            self.field.pulse = ease(self.field.pulse, pulse_t, 0.55);
            self.field.pan = ease(self.field.pan, pan_t, 0.30);
        }
        self.field
    }

    fn look(&mut self, ctx: &RenderCtx, audio: &AudioFeatures) -> Look {
        let t = ctx.elapsed_s as f32;
        let intention = ctx.intention.as_ref().filter(|i| i.active);
        let speed_mul = intention
            .map(|i| i.movement_speed.clamp(0.2, 2.5))
            .unwrap_or(1.0);
        let inten_sens = intention.map(|i| i.intensity).unwrap_or(1.0);
        let palette_off = intention.map(|i| i.palette_shift / 360.0).unwrap_or(0.0);
        let st = self.advance(t, audio, speed_mul);
        let active = audio.active || audio.level > 0.02;
        let sc = |v: f32| (self.scaled(v) * inten_sens).clamp(0.0, 1.0);

        let mut bands = [0.0f32; BANDS];
        for (i, &v) in audio.bands.iter().enumerate() {
            bands[i] = sc(v);
        }

        let phase = t * self.colour_speed * 0.75
            + st.hue * 0.38
            + audio.transition * 0.22
            + (audio.centroid - 0.5) * 0.05
            + (audio.warmth - 0.5) * 0.08
            + palette_off;
        let anchors = [
            Rgba::from_rgb63(self.colour_low),
            Rgba::from_rgb63(self.colour_mid),
            Rgba::from_rgb63(self.colour_high),
        ];

        let pan = (st.pan - 0.5) * self.pan_spread.clamp(0.0, 1.0) * 0.55;

        let kick_onset = range_peak(&audio.onsets, 0..3);
        let snare_onset = range_peak(&audio.onsets, 4..8);
        let hat_onset = range_peak(&audio.onsets, 9..BANDS);
        let pluck_onset = range_peak(&audio.onsets, 3..9);

        let kick = (kick_onset * (0.45 + 0.55 * sc(audio.bass)) * self.beat_power).clamp(0.0, 1.0);
        let snare =
            (snare_onset * (0.45 + 0.55 * sc(audio.drums)) * self.beat_power).clamp(0.0, 1.0);
        let hat = (hat_onset * (0.45 + 0.55 * sc(audio.treble)) * self.beat_power).clamp(0.0, 1.0);
        let pluck = (pluck_onset * (0.35 + 0.65 * (1.0 - audio.flatness)) * self.beat_power)
            .clamp(0.0, 1.0);

        Look {
            t,
            active,
            level: sc(audio.level),
            bass: sc(audio.bass),
            drums: (sc(audio.drums) * self.drum_response).clamp(0.0, 1.0),
            vocals: (sc(audio.vocals) * self.vocal_response).clamp(0.0, 1.0),
            high: sc(audio.treble),
            kick,
            snare,
            hat,
            pluck,
            bands,
            onsets: audio.onsets,
            tempo: audio.tempo,
            motion: st.motion,
            surge: st.surge,
            pulse: st.pulse,
            transition: audio.transition,
            punch: sc(audio.punch),
            width: audio.width,
            flatness: audio.flatness,
            echo: audio.echo,
            motion_t: st.motion_phase,
            pan_shift: pan,
            anchors,
            phase,
            heart_colour: palette(anchors, phase),
            crown_colour: palette(anchors, phase + 0.42),
            vocal_colour: palette(anchors, phase + 0.10),
            drum_colour: palette(anchors, phase + 0.64),
        }
    }

    fn paint(&mut self, ctx: &RenderCtx, audio: &AudioFeatures, out: &mut Frame) {
        let look = self.look(ctx, audio);
        match self.variant {
            Variant::Bars => self.paint_bars(&look, out),
            Variant::Blobs => self.paint_blobs(&look, out),
            Variant::Rings => self.paint_rings(&look, out),
            Variant::Spokes => self.paint_spokes(&look, out),
            Variant::Sparks => self.paint_sparks(&look, out),
            Variant::Tide => self.paint_tide(&look, out),
            Variant::Orbit => self.paint_orbit(&look, out),
            Variant::Terrain => self.paint_terrain(&look, out),
        }
        if self.brightness < 1.0 {
            out.scale_rgb(self.brightness.clamp(0.0, 1.0));
        }
        self.apply_afterimage(out, audio.echo);
    }

    fn idle(&self, px: f32, py: f32, t: f32) -> f32 {
        let r = ((px * px + py * py).sqrt() / FRAC_1_SQRT_2).clamp(0.0, 1.0);
        blob(r, 0.18) * self.idle_glow * (0.75 + 0.25 * (t * 0.7).sin())
    }

    fn paint_section_wave(&self, look: &Look, out: &mut Frame) {
        if !look.active || look.transition < 0.01 {
            return;
        }
        let shock_r = (1.0 - look.transition) * 1.05;
        let (w, h) = (out.width, out.height);
        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let px = px - look.pan_shift * 0.5;
                let r = ((px * px + py * py).sqrt() / FRAC_1_SQRT_2).clamp(0.0, 1.0);
                let ring = blob(r - shock_r, 0.085) * look.transition * 0.85;
                let wash = look.transition * 0.06;
                let add = ring + wash;
                if add <= 0.0 {
                    continue;
                }
                let p = out.get(x, y);
                let colour = Rgba::lerp(look.heart_colour, look.crown_colour, 0.5);
                out.set(
                    x,
                    y,
                    Rgba::new(
                        (p.r + colour.r * add).clamp(0.0, 1.0),
                        (p.g + colour.g * add).clamp(0.0, 1.0),
                        (p.b + colour.b * add).clamp(0.0, 1.0),
                        1.0,
                    ),
                );
            }
        }
    }

    // bars –––––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_bars(&self, look: &Look, out: &mut Frame) {
        let (w, h) = (out.width, out.height);
        let rows = h.max(1) as f32;
        let tick = (look.t * 6.0).floor() as u32;
        let surge = (look.surge - 0.5) * 0.5;

        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let pos = if w > 1 {
                    x as f32 / (w - 1) as f32
                } else {
                    0.5
                };
                let band_pos = pos * (BANDS - 1) as f32;
                let energy = sector_sample(&look.bands, band_pos);
                let onset = sector_sample(&look.onsets, band_pos);
                let height = (rows - 0.25)
                    * ((0.04 + 0.96 * energy).powf(0.9) + surge * 0.25).clamp(0.0, 1.0);
                let fill = (height - y as f32).clamp(0.0, 1.0);
                let pan_bias = (1.0 + (pos - 0.5) * look.pan_shift * 0.9).max(0.2);
                let colour = palette(look.anchors, look.phase + pos * 0.50);

                let mut light = Light::default();
                if look.active {
                    let body =
                        fill * (0.25 + 0.75 * energy) * (0.45 + 0.55 * look.level) * pan_bias;
                    light.add(colour, body);

                    let cap = (0.55 - (y as f32 - height).abs()).max(0.0);
                    light.add(
                        look.crown_colour,
                        cap * (0.5 + 0.5 * onset)
                            * (0.8 + 0.6 * look.punch + 0.8 * look.transition)
                            * 0.9,
                    );
                }

                let _ = (px, py);
                out.set(x, y, light.pixel());
            }
        }
    }

    // blobs ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_blobs(&self, look: &Look, out: &mut Frame) {
        let t = look.t;
        let drift = self.drift.clamp(0.0, 1.0);
        let bass_c = (
            -0.19 + look.pan_shift * 0.45 + 0.10 * (t * 0.21).sin() * (0.4 + drift),
            -0.10 + 0.07 * (t * 0.17).cos(),
        );
        let vocal_c = (
            0.12 + look.pan_shift + look.width * 0.07 + 0.10 * (t * 0.13 + 1.3).sin(),
            0.05 + 0.07 * (t * 0.19 + 0.7).cos(),
        );
        let high_c = (
            0.03 + look.pan_shift * 0.70 - look.width * 0.05 + 0.13 * (t * 0.11 + 2.1).sin(),
            -0.17 + 0.09 * (t * 0.23 + 1.1).cos(),
        );
        let surge = (look.surge - 0.5) * 0.08;
        let bass_r = 0.10 + 0.22 * look.bass + surge + 0.06 * look.transition;
        let vocal_r = 0.08 + 0.17 * look.vocals + surge * 0.6 + 0.04 * look.transition;
        let high_r = 0.06 + 0.14 * look.high + 0.03 * look.hat + surge * 0.5;

        let (w, h) = (out.width, out.height);
        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let mut light_bass = 0.0;
                let mut light_vocal = 0.0;
                let mut light_high = 0.0;
                if look.active {
                    light_bass = blob(
                        ((px - bass_c.0).powi(2) + (py - bass_c.1).powi(2)).sqrt(),
                        bass_r,
                    ) * (0.25 + 0.75 * look.bass);
                    light_vocal = blob(
                        ((px - vocal_c.0).powi(2) + (py - vocal_c.1).powi(2)).sqrt(),
                        vocal_r,
                    ) * (0.20 + 0.80 * look.vocals);
                    light_high = blob(
                        ((px - high_c.0).powi(2) + (py - high_c.1).powi(2)).sqrt(),
                        high_r,
                    ) * (0.20 + 0.80 * look.high)
                        * (1.0 + 0.25 * look.hat);
                }

                let mut light = Light::default();
                light.add(look.heart_colour, light_bass);
                light.add(look.vocal_colour, light_vocal);
                light.add(look.crown_colour, light_high);
                light.add(look.heart_colour, self.idle(px, py, t));
                out.set(x, y, light.pixel());
            }
        }
    }

    // rings ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_rings(&self, look: &Look, out: &mut Frame) {
        let (w, h) = (out.width, out.height);
        let kick_r = 0.17 + (1.0 - look.kick) * 0.46;
        let snare_r = 0.14 + (1.0 - look.snare) * 0.54;
        let hat_r = 0.22 + (1.0 - look.hat) * 0.48;
        let ring_w = (0.030 + self.band_width.clamp(0.0, 0.5) * 0.12) * (0.75 + 0.50 * look.pulse);
        let core_r = (0.10 + 0.05 * look.bass + 0.05 * look.vocals + (look.surge - 0.5) * 0.03)
            .clamp(0.07, 0.22);

        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let px = px - look.pan_shift * 0.55;
                let r = ((px * px + py * py).sqrt() / FRAC_1_SQRT_2).clamp(0.0, 1.0);

                let mut light = Light::default();
                if look.active {
                    let core = inside(core_r, r, 0.07) * (0.25 + 0.75 * look.vocals.max(look.bass));
                    light.add(look.vocal_colour, core);
                    light.add(
                        look.heart_colour,
                        blob(r - kick_r, ring_w) * look.kick * (0.50 + 0.50 * look.drums),
                    );
                    light.add(
                        look.drum_colour,
                        blob(r - snare_r, ring_w * 0.9) * look.snare * 0.90,
                    );
                    light.add(
                        look.crown_colour,
                        blob(r - hat_r, ring_w * 0.75) * look.hat * 0.85,
                    );
                }
                out.set(x, y, light.pixel());
            }
        }
        self.paint_section_wave(look, out);
    }

    // spokes –––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_spokes(&self, look: &Look, out: &mut Frame) {
        let (w, h) = (out.width, out.height);
        let rot = look.motion_t
            * (0.025 + 0.20 * self.flow_speed.clamp(0.0, 2.0))
            * (0.35 + 0.65 * look.motion)
            * (0.70 + 0.60 * look.tempo)
            + look.transition * 0.6;

        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let px = px - look.pan_shift * 0.50;
                let r = ((px * px + py * py).sqrt() / FRAC_1_SQRT_2).clamp(0.0, 1.0);
                let theta = py.atan2(px);
                let turn = theta / TAU + 0.5 + rot;
                let seg = turn * BANDS as f32 - 0.5;
                let gap = sector_gap(seg);
                let energy = sector_sample(&look.bands, seg);
                let len = (0.16 + 0.80 * energy + 0.06 * (look.surge - 0.5)).clamp(0.12, 1.05);
                let radial = smoothstep((len - r) / 0.10) * smoothstep((r - 0.10) / 0.09);
                let colour = palette(look.anchors, look.phase + seg / BANDS as f32 * 0.90);

                let mut light = Light::default();
                if look.active {
                    let chase = 0.72 + 0.28 * blob(turn_distance(turn, look.t * 0.10), 0.10);
                    let body =
                        radial * gap * (0.12 + 0.88 * energy) * (0.45 + 0.55 * look.level) * chase;
                    light.add(colour, body);
                    light.add(look.heart_colour, blob(r - 0.92, 0.03) * 0.12 * look.level);

                    let tip = blob(r - len, 0.055) * gap;
                    let twinkle = hash01(seg.floor(), (look.t * 5.0).floor(), 53);
                    light.add(
                        look.crown_colour,
                        tip * look.hat * (0.40 + 0.60 * twinkle) * 0.90,
                    );
                    light.add(look.crown_colour, tip * look.pluck * 0.50);

                    let core = blob(r, 0.16) * (0.15 + 0.85 * look.vocals);
                    light.add(look.vocal_colour, core);
                }

                out.set(x, y, light.pixel());
            }
        }
    }

    // sparks –––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_sparks(&self, look: &Look, out: &mut Frame) {
        let (w, h) = (out.width, out.height);
        let tick = (look.t * 7.0).floor();
        let comet_x = -0.22 + 0.44 * (look.t * 0.13).sin();
        let comet_y = 0.10 * (look.t * 0.17 + 0.6).cos();

        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let px = px - look.pan_shift * 0.35;
                let mut light = Light::default();

                if look.active {
                    for b in 0..BANDS {
                        let (ax0, ay) = SPARK_ANCHORS[b];
                        let ax = ax0 + look.pan_shift * 0.25;
                        let dx = px - ax;
                        let dy = py - ay;
                        let core = blob((dx * dx + dy * dy).sqrt(), 0.085);
                        let gx = (-(dx / 0.10).powi(2)).exp();
                        let gy = (-(dy / 0.10).powi(2)).exp();
                        let arms = (gx * (-(dy / 0.24).powi(2)).exp()
                            + gy * (-(dx / 0.24).powi(2)).exp())
                            * 0.26;
                        let shape = (core + arms).min(1.0);
                        let amount = look.bands[b] * 0.30
                            + look.onsets[b] * self.beat_power * 1.05
                            + look.transition * 0.5;
                        if amount <= 0.0 {
                            continue;
                        }
                        let colour =
                            palette(look.anchors, look.phase + b as f32 / BANDS as f32 * 0.85);
                        light.add(colour, shape * amount);
                    }

                    let streak = (px - comet_x + (py - comet_y) * 0.90).abs();
                    light.add(look.vocal_colour, blob(streak, 0.09) * look.vocals * 0.35);

                    let twinkle = hash01(x as f32, y as f32, tick as u32 + 13);
                    let gate =
                        (look.hat * (0.40 + 0.60 * look.high) - (1.0 - twinkle) * 0.55).max(0.0);
                    light.add(look.crown_colour, gate * (0.35 + 0.35 * self.turbulence));

                    let glint =
                        (hash01(x as f32 * 2.1, y as f32 * 1.7, tick as u32 + 29) - 0.90).max(0.0);
                    light.add(
                        look.crown_colour,
                        glint * look.pluck * (0.5 + 2.0 * self.turbulence),
                    );
                }

                out.set(x, y, light.pixel());
            }
        }
    }

    // tide –––––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_tide(&self, look: &Look, out: &mut Frame) {
        let (w, h) = (out.width, out.height);
        let speed = (0.35 + 0.65 * self.flow_speed.clamp(0.0, 2.0))
            * (0.65 + 0.7 * look.tempo)
            * (0.8 + 0.4 * look.pulse);
        let phase = look.motion_t * speed;
        let tick = (look.t * 5.0).floor() as u32;
        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let pos = if w > 1 {
                    x as f32 / (w - 1) as f32
                } else {
                    0.5
                };
                let u = pos * 2.0 - 1.0;
                let gate = if look.active {
                    0.3 + 0.7 * look.level
                } else {
                    0.05
                };
                let mut centre = 0.17 * (u * 4.7 - phase * 2.0).sin() * (0.3 + 0.7 * look.bass)
                    + 0.12 * (u * 11.0 - phase * 3.1 + 1.3).sin() * (0.3 + 0.7 * look.vocals)
                    + 0.07 * (u * 23.0 - phase * 4.7).sin() * (0.3 + 0.7 * look.high);
                centre +=
                    (look.surge - 0.5) * 0.08 + look.transition * 0.10 + look.pan_shift * 0.25;
                centre += if px < 0.0 {
                    -look.width * 0.05
                } else {
                    look.width * 0.05
                };
                let thickness = ((0.035 + self.band_width.clamp(0.0, 0.5) * 0.35)
                    * (1.0 + look.flatness * 0.8)
                    * (1.2 - 0.5 * look.punch))
                    .max(0.015);
                let crest = blob(py - centre, thickness).powf(1.0 + look.punch * 1.5);
                let fill = smoothstep((centre - py) / 0.10) * 0.22 * look.level;
                let onset = sector_sample(&look.onsets, pos * (BANDS - 1) as f32);
                let colour = palette(look.anchors, look.phase + pos * 0.6);
                let mut light = Light::default();
                light.add(colour, crest * gate * (0.35 + 0.65 * look.level));
                light.add(colour, fill * 0.5);
                light.add(
                    look.crown_colour,
                    crest * onset * self.beat_power * 0.5 * gate,
                );
                if crest > 0.3 && look.active {
                    let glint = (hash01(x as f32 * 3.1, tick as f32, 97) - 0.82).max(0.0);
                    light.add(
                        look.crown_colour,
                        glint * look.pluck * (0.5 + 2.0 * self.turbulence),
                    );
                }
                out.set(x, y, light.pixel());
            }
        }
    }

    // orbit ––––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_orbit(&self, look: &Look, out: &mut Frame) {
        let (w, h) = (out.width, out.height);
        let centre = (look.pan_shift * 0.5, (look.surge - 0.5) * 0.06);
        let speed =
            (0.5 + look.tempo * 1.4 + look.pulse * 0.8) * (0.35 + self.flow_speed.clamp(0.0, 2.0));
        // (element value, base radius, orbit direction/speed, accent, colour)
        let sats: [(f32, f32, f32, f32, Rgba); 4] = [
            (look.bass, 0.16, 1.0, look.kick, look.heart_colour),
            (look.drums, 0.26, -1.3, look.snare, look.drum_colour),
            (look.vocals, 0.36, 0.8, look.pluck, look.vocal_colour),
            (look.high, 0.46, -1.7, look.hat, look.crown_colour),
        ];
        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let dx = px - centre.0;
                let dy = py - centre.1;
                let dist = (dx * dx + dy * dy).sqrt();
                let mut light = Light::default();
                if look.active {
                    // Faint orbit paths.
                    for (elem, radius, _, _, _) in sats {
                        light.add(
                            look.heart_colour,
                            blob(dist - radius, 0.012) * 0.07 * elem * look.level,
                        );
                    }
                    let core = blob(dist, 0.07 + 0.03 * look.bass)
                        * (0.3 + 0.7 * look.bass.max(look.vocals));
                    light.add(look.vocal_colour, core);
                    for (idx, (elem, radius0, dir, accent, colour)) in sats.iter().enumerate() {
                        let radius = radius0
                            * (0.8 + 0.35 * look.surge + 0.25 * look.transition + 0.10 * accent);
                        let ang = look.motion_t * speed * dir + idx as f32 * 1.93;
                        let size = 0.045 + 0.06 * elem + 0.03 * accent;
                        let flare = 1.0 + look.transition * 0.5;
                        for g in 0..4 {
                            let ga = ang - dir * 0.35 * g as f32 * (0.3 + look.echo);
                            let sx = centre.0 + ga.cos() * radius;
                            let sy = centre.1 + ga.sin() * radius;
                            let d = ((px - sx).powi(2) + (py - sy).powi(2)).sqrt();
                            let fall = [1.0, 0.45, 0.22, 0.1][g];
                            light.add(*colour, blob(d, size) * (0.25 + 0.75 * elem) * fall * flare);
                        }
                    }
                }
                out.set(x, y, light.pixel());
            }
        }
    }

    // terrain ––––––––––––––––––––––––––––––––––––––––––––––––––––––

    fn paint_terrain(&self, look: &Look, out: &mut Frame) {
        let (w, h) = (out.width, out.height);
        let tick = (look.t * 4.0).floor() as u32;
        // (element, baseline, frequency, speed factor, colour, seed)
        let ridges: [(f32, f32, f32, f32, Rgba, u32); 3] = [
            (look.vocals, 0.20, 2.0, 0.7, look.vocal_colour, 11),
            (look.drums, 0.02, 3.1, 1.0, look.drum_colour, 23),
            (look.bass, -0.18, 1.3, 0.5, look.heart_colour, 37),
        ];
        for y in 0..h {
            for x in 0..w {
                let (_px, py) = unit(x, y, w, h);
                let pos = if w > 1 {
                    x as f32 / (w - 1) as f32
                } else {
                    0.5
                };
                let u = pos * 2.0 - 1.0;
                let mut light = Light::default();
                if look.active {
                    // Sky tint above the back ridge, from overall level.
                    let sky = smoothstep((py - 0.22) / 0.25) * 0.06 * look.level;
                    light.add(look.crown_colour, sky);
                    for (elem, baseline, freq, spd, colour, seed) in ridges {
                        let amp = (0.35 + 0.65 * elem) * (1.0 + look.transition * 0.5);
                        let jitter = (hash01(x as f32, (tick + seed) as f32, 53) - 0.5)
                            * 0.05
                            * (0.3 + self.turbulence);
                        let ridge_y = baseline
                            + amp
                                * 0.14
                                * ((u * freq * 3.0 - look.motion_t * spd * (0.5 + look.tempo))
                                    .sin()
                                    + 0.45
                                        * (u * freq * 7.0 - look.motion_t * spd * 1.7
                                            + seed as f32)
                                            .sin())
                            + jitter;
                        let crest = blob(py - ridge_y, 0.035);
                        let fill = smoothstep((ridge_y - py) / 0.06);
                        light.add(
                            colour,
                            crest * (0.3 + 0.7 * elem) * (1.0 + 0.5 * look.transition),
                        );
                        light.add(colour, fill * 0.16 * (0.3 + 0.7 * elem));
                    }
                }
                out.set(x, y, light.pixel());
            }
        }
    }

    fn apply_afterimage(&mut self, out: &mut Frame, echo: f32) {
        let persistence = (self.trail * (0.72 + 0.28 * echo)).clamp(0.0, 0.85);
        let len = out.width * out.height;
        if self.afterimage.len() != len {
            self.afterimage = vec![Rgba::CLEAR; len];
        }
        if persistence < 0.005 {
            self.afterimage.clear();
            self.afterimage.resize(len, Rgba::CLEAR);
            return;
        }
        for (i, p) in out.pixels_mut().iter_mut().enumerate() {
            let old = self.afterimage[i];
            let fade = persistence;
            p.r = p.r.max(old.r * fade);
            p.g = p.g.max(old.g * fade);
            p.b = p.b.max(old.b * fade);
            p.a = 1.0;
            self.afterimage[i] = *p;
        }
    }
}

impl AmbienceMode for SongMood {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Song Mood"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::AudioDriven
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            ParamSpec {
                key: "variant",
                label: "Effect",
                kind: crate::ambience::mode::ParamKind::Choice {
                    options: Variant::OPTIONS,
                },
                default: ParamValue::Choice("blobs".to_string()),
                hint: "Eight separate effects: bars, blobs, rings, spokes, sparks, tide, orbit and terrain.",
            },
            colour_spec(
                "colour_low",
                "Low colour",
                [10, 26, 63],
                "First stop of the looping palette.",
            ),
            colour_spec(
                "colour_mid",
                "Mid colour",
                [63, 16, 44],
                "Second stop of the looping palette.",
            ),
            colour_spec(
                "colour_high",
                "High colour",
                [63, 50, 14],
                "Third stop of the looping palette.",
            ),
            number_spec(
                "colour_speed",
                "Colour drift",
                0.0,
                0.4,
                0.005,
                0.09,
                "How fast the palette crossfades.",
            ),
            number_spec(
                "drift",
                "Drift",
                0.0,
                1.0,
                0.01,
                0.45,
                "How far the shapes wander from their home position.",
            ),
            number_spec(
                "flow_speed",
                "Flow speed",
                0.0,
                2.0,
                0.01,
                0.35,
                "Speed of the chase and the pinwheel rotation.",
            ),
            number_spec(
                "turbulence",
                "Sparkle",
                0.0,
                1.0,
                0.01,
                0.35,
                "Irregular twinkle in bars, spokes and sparks.",
            ),
            number_spec(
                "band_width",
                "Ring thickness",
                0.08,
                0.4,
                0.01,
                0.16,
                "Thickness of the ring and spoke strokes.",
            ),
            number_spec(
                "sensitivity",
                "Sensitivity",
                0.3,
                3.0,
                0.05,
                1.0,
                "How strongly the elements drive the light.",
            ),
            number_spec(
                "beat_power",
                "Onset response",
                0.0,
                1.0,
                0.01,
                0.7,
                "Strength of beat pulses, rings and segment flashes.",
            ),
            number_spec(
                "drum_response",
                "Drum response",
                0.0,
                2.0,
                0.01,
                1.0,
                "How strongly the separated drum element drives pulses.",
            ),
            number_spec(
                "vocal_response",
                "Vocal response",
                0.0,
                2.0,
                0.01,
                1.0,
                "How strongly the separated vocal element drives its shape.",
            ),
            number_spec(
                "pan_spread",
                "Stereo spread",
                0.0,
                1.0,
                0.01,
                0.6,
                "How far the pan position moves the shapes left and right.",
            ),
            number_spec(
                "trail",
                "Echo trail",
                0.0,
                0.95,
                0.01,
                0.12,
                "Afterimage left by repeated motifs. Higher is longer.",
            ),
            number_spec(
                "idle_glow",
                "Idle glow",
                0.0,
                0.3,
                0.005,
                0.055,
                "Dim light shown when there is no audio.",
            ),
            number_spec(
                "brightness",
                "Brightness",
                0.0,
                1.0,
                0.01,
                1.0,
                "Output ceiling.",
            ),
        ]
    }

    fn param(&self, key: &str) -> Option<ParamValue> {
        match key {
            "variant" => Some(ParamValue::Choice(self.variant.as_str().to_string())),
            "colour_low" => Some(ParamValue::Colour(self.colour_low)),
            "colour_mid" => Some(ParamValue::Colour(self.colour_mid)),
            "colour_high" => Some(ParamValue::Colour(self.colour_high)),
            "colour_speed" => Some(ParamValue::Number(self.colour_speed)),
            "drift" => Some(ParamValue::Number(self.drift)),
            "flow_speed" => Some(ParamValue::Number(self.flow_speed)),
            "turbulence" => Some(ParamValue::Number(self.turbulence)),
            "band_width" => Some(ParamValue::Number(self.band_width)),
            "sensitivity" => Some(ParamValue::Number(self.sensitivity)),
            "beat_power" => Some(ParamValue::Number(self.beat_power)),
            "drum_response" => Some(ParamValue::Number(self.drum_response)),
            "vocal_response" => Some(ParamValue::Number(self.vocal_response)),
            "pan_spread" => Some(ParamValue::Number(self.pan_spread)),
            "trail" => Some(ParamValue::Number(self.trail)),
            "idle_glow" => Some(ParamValue::Number(self.idle_glow)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        if key == "variant" {
            let ParamValue::Choice(s) = value else {
                return Err("variant must be a choice".to_string());
            };
            let next = Variant::parse(&s).ok_or_else(|| format!("unknown song effect '{s}'"))?;
            if next != self.variant {
                self.variant = next;
                self.afterimage.clear();
            }
            return Ok(());
        }
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour_low", ParamValue::Colour(c)) => self.colour_low = c,
            ("colour_mid", ParamValue::Colour(c)) => self.colour_mid = c,
            ("colour_high", ParamValue::Colour(c)) => self.colour_high = c,
            ("colour_speed", ParamValue::Number(n)) => self.colour_speed = n,
            ("drift", ParamValue::Number(n)) => self.drift = n,
            ("flow_speed", ParamValue::Number(n)) => self.flow_speed = n,
            ("turbulence", ParamValue::Number(n)) => self.turbulence = n,
            ("band_width", ParamValue::Number(n)) => self.band_width = n,
            ("sensitivity", ParamValue::Number(n)) => self.sensitivity = n,
            ("beat_power", ParamValue::Number(n)) => self.beat_power = n,
            ("drum_response", ParamValue::Number(n)) => self.drum_response = n,
            ("vocal_response", ParamValue::Number(n)) => self.vocal_response = n,
            ("pan_spread", ParamValue::Number(n)) => self.pan_spread = n,
            ("trail", ParamValue::Number(n)) => self.trail = n,
            ("idle_glow", ParamValue::Number(n)) => self.idle_glow = n,
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        self.paint(ctx, &AudioFeatures::default(), out);
        Ok(())
    }

    fn render_audio(
        &mut self,
        ctx: &RenderCtx,
        audio: &AudioFeatures,
        out: &mut Frame,
    ) -> Result<(), String> {
        self.paint(ctx, audio, out);
        Ok(())
    }
}
