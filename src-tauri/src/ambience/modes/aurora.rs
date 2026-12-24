//! src-tauri/src/ambience/modes/aurora.rs
//! aurora: luminous curtains that drift and ripple

use super::common::{colour_spec, number_spec, smoothstep, unit};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "aurora";

pub struct Aurora {
    colour_a: [u8; 3],
    colour_b: [u8; 3],
    colour_c: [u8; 3],
    speed: f32,
    bands: u32,
    width: f32,
    brightness: f32,
}

impl Default for Aurora {
    fn default() -> Self {
        Self {
            colour_a: [10, 63, 45],
            colour_b: [30, 20, 63],
            colour_c: [8, 40, 58],
            speed: 0.12,
            bands: 3,
            width: 0.24,
            brightness: 0.9,
        }
    }
}

impl Aurora {
    fn band_colour(&self, k: usize, mixed: f32) -> Rgba {
        let a = Rgba::from_rgb63(self.colour_a);
        let b = Rgba::from_rgb63(self.colour_b);
        let c = Rgba::from_rgb63(self.colour_c);
        match k % 3 {
            0 => Rgba::lerp(a, b, mixed),
            1 => Rgba::lerp(b, c, mixed),
            _ => Rgba::lerp(c, a, mixed),
        }
    }
}

impl AmbienceMode for Aurora {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Aurora"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec(
                "colour_a",
                "Curtain green",
                [10, 63, 45],
                "First curtain colour.",
            ),
            colour_spec(
                "colour_b",
                "Curtain violet",
                [30, 20, 63],
                "Second curtain colour.",
            ),
            colour_spec(
                "colour_c",
                "Curtain blue",
                [8, 40, 58],
                "Third curtain colour.",
            ),
            number_spec(
                "speed",
                "Movement",
                0.0,
                1.0,
                0.01,
                0.12,
                "How quickly the curtains drift.",
            ),
            number_spec("bands", "Bands", 1.0, 6.0, 1.0, 3.0, "Number of curtains."),
            number_spec(
                "width",
                "Width",
                0.05,
                0.6,
                0.01,
                0.24,
                "Softness of each curtain.",
            ),
            number_spec(
                "brightness",
                "Brightness",
                0.0,
                1.0,
                0.01,
                0.9,
                "Output ceiling.",
            ),
        ]
    }

    fn param(&self, key: &str) -> Option<ParamValue> {
        match key {
            "colour_a" => Some(ParamValue::Colour(self.colour_a)),
            "colour_b" => Some(ParamValue::Colour(self.colour_b)),
            "colour_c" => Some(ParamValue::Colour(self.colour_c)),
            "speed" => Some(ParamValue::Number(self.speed)),
            "bands" => Some(ParamValue::Number(self.bands as f32)),
            "width" => Some(ParamValue::Number(self.width)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour_a", ParamValue::Colour(c)) => self.colour_a = c,
            ("colour_b", ParamValue::Colour(c)) => self.colour_b = c,
            ("colour_c", ParamValue::Colour(c)) => self.colour_c = c,
            ("speed", ParamValue::Number(n)) => self.speed = n,
            ("bands", ParamValue::Number(n)) => self.bands = n.round().clamp(1.0, 6.0) as u32,
            ("width", ParamValue::Number(n)) => self.width = n,
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let t = ctx.elapsed_s as f32 * (0.06 + self.speed * 0.5);
        let (w, h) = (out.width, out.height);
        for y in 0..h {
            let py = y as f32 / (h.max(2) - 1) as f32;
            let curtain_reach = smoothstep((py - 0.05) / 0.95).powf(0.65);
            for x in 0..w {
                let (px, _) = unit(x, y, w, h);
                let mut acc = [0.0f32; 3];

                for k in 0..self.bands as usize {
                    let phase = k as f32 * 1.7;
                    let centre = 0.5 + 0.34 * (t * (0.6 + k as f32 * 0.17) + phase).sin();
                    let d = px - centre;
                    let sigma = self.width * (0.7 + 0.3 * (t * 0.4 + phase * 2.1).sin());
                    let band = (-(d * d) / (2.0 * sigma * sigma)).exp();

                    let ripple = 0.55 + 0.45 * (py * 9.0 + t * 3.0 + phase).sin().abs();
                    let lit = band * curtain_reach * ripple;
                    if lit <= 0.0 {
                        continue;
                    }
                    let mixed = (px * 0.5 + 0.5 + 0.15 * (t + phase).sin()).clamp(0.0, 1.0);
                    let c = self.band_colour(k, mixed);
                    acc[0] = 1.0 - (1.0 - acc[0]) * (1.0 - c.r * lit);
                    acc[1] = 1.0 - (1.0 - acc[1]) * (1.0 - c.g * lit);
                    acc[2] = 1.0 - (1.0 - acc[2]) * (1.0 - c.b * lit);
                }

                let peak = acc[0].max(acc[1]).max(acc[2]);
                let k = self.brightness;
                out.set(
                    x,
                    y,
                    Rgba::new(acc[0] * k, acc[1] * k, acc[2] * k, peak.min(1.0)),
                );
            }
        }
        Ok(())
    }
}
