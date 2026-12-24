//! src-tauri/src/ambience/modes/ripples.rs
//! ripples: concentric pulses expanding from the centre

use super::common::{colour_spec, number_spec, smoothstep, unit};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "ripples";

pub struct Ripples {
    colour: [u8; 3],
    speed: f32,
    interval_s: f32,
    ring_width: f32,
    count: u32,
    decay: f32,
    brightness: f32,
}

impl Default for Ripples {
    fn default() -> Self {
        Self {
            colour: [20, 44, 63],
            speed: 0.35,
            interval_s: 2.4,
            ring_width: 0.16,
            count: 3,
            decay: 0.62,
            brightness: 1.0,
        }
    }
}

impl Ripples {
    fn rate(&self) -> f32 {
        0.10 + self.speed.clamp(0.0, 1.0) * 0.62
    }

    fn ring(&self, dist: f32, t: f32) -> f32 {
        let interval = self.interval_s.max(0.2);
        let rate = self.rate();
        let newest_age = t.rem_euclid(interval);
        let mut best = 0.0f32;
        for i in 0..self.count {
            if t < i as f32 * interval {
                continue;
            }
            let age = newest_age + i as f32 * interval;
            let radius = age * rate;
            if radius > 0.95 {
                continue;
            }
            let lag = (dist - radius).abs();
            let width = self.ring_width.max(0.02);
            if lag > width {
                continue;
            }
            let band = smoothstep(1.0 - lag / width);
            let fade = (1.0 - radius * 0.55).clamp(0.2, 1.0);
            let strength = band * fade * self.decay.powi(i as i32);
            if strength > best {
                best = strength;
            }
        }
        let core = smoothstep((0.14 - dist) / 0.14) * 0.35;
        (best.max(core)).clamp(0.0, 1.0)
    }
}

impl AmbienceMode for Ripples {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Ripples"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec(
                "colour",
                "Ripple colour",
                [20, 44, 63],
                "Tint of the rings.",
            ),
            number_spec(
                "speed",
                "Speed",
                0.0,
                1.0,
                0.01,
                0.35,
                "How fast a ripple expands.",
            ),
            number_spec(
                "interval_s",
                "Interval",
                0.2,
                12.0,
                0.1,
                2.4,
                "Seconds between ripples.",
            ),
            number_spec(
                "ring_width",
                "Ring width",
                0.02,
                0.6,
                0.01,
                0.16,
                "Thickness of the bright band.",
            ),
            number_spec(
                "count",
                "Rings",
                1.0,
                6.0,
                1.0,
                3.0,
                "How many rings may be alive.",
            ),
            number_spec(
                "decay",
                "Decay",
                0.0,
                1.0,
                0.01,
                0.62,
                "Diminishing strength of older rings.",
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
            "colour" => Some(ParamValue::Colour(self.colour)),
            "speed" => Some(ParamValue::Number(self.speed)),
            "interval_s" => Some(ParamValue::Number(self.interval_s)),
            "ring_width" => Some(ParamValue::Number(self.ring_width)),
            "count" => Some(ParamValue::Number(self.count as f32)),
            "decay" => Some(ParamValue::Number(self.decay)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour", ParamValue::Colour(c)) => self.colour = c,
            ("speed", ParamValue::Number(n)) => self.speed = n,
            ("interval_s", ParamValue::Number(n)) => self.interval_s = n,
            ("ring_width", ParamValue::Number(n)) => self.ring_width = n,
            ("count", ParamValue::Number(n)) => self.count = n.round().clamp(1.0, 6.0) as u32,
            ("decay", ParamValue::Number(n)) => self.decay = n,
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let t = ctx.elapsed_s as f32;
        let c = Rgba::from_rgb63(self.colour);
        let k = self.brightness;
        let (w, h) = (out.width, out.height);
        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let dist = (px * px + py * py).sqrt();
                let a = self.ring(dist, t);
                // Straight alpha: the compositor multiplies by `a`.
                out.set(x, y, Rgba::new(c.r, c.g, c.b, (a * k).clamp(0.0, 1.0)));
            }
        }
        Ok(())
    }
}
