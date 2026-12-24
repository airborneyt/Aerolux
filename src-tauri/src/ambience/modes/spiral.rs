//! src-tauri/src/ambience/modes/spiral.rs
//! spiral: a rotating spiral arm crossing the canvas

use std::f32::consts::TAU;

use super::common::{colour_spec, number_spec, unit};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "spiral";

pub struct Spiral {
    colour_a: [u8; 3],
    colour_b: [u8; 3],
    tightness: f32,
    arm_width: f32,
    speed: f32,
    arms: u32,
    clockwise: bool,
    brightness: f32,
}

impl Default for Spiral {
    fn default() -> Self {
        Self {
            colour_a: [63, 42, 12],
            colour_b: [22, 12, 63],
            tightness: 1.2,
            arm_width: 0.42,
            speed: 0.18,
            arms: 2,
            clockwise: true,
            brightness: 1.0,
        }
    }
}

impl Spiral {
    fn arm(&self, px: f32, py: f32, t: f32) -> f32 {
        let r = (px * px + py * py).sqrt();
        let theta = py.atan2(px);
        let dir = if self.clockwise { -1.0 } else { 1.0 };
        let rotation = dir * t * self.speed * TAU;
        let mut best = 0.0f32;
        for k in 0..self.arms.max(1) {
            let offset = k as f32 * TAU / self.arms.max(1) as f32;
            let arm_angle = rotation + offset - r * self.tightness;
            let mut diff = (theta - arm_angle).rem_euclid(TAU);
            if diff > std::f32::consts::PI {
                diff -= TAU;
            }
            let a = 1.0 - diff.abs() / self.arm_width.max(1e-4);
            if a > best {
                best = a;
            }
        }
        best.clamp(0.0, 1.0)
    }
}

impl AmbienceMode for Spiral {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Spiral"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec(
                "colour_a",
                "Inner colour",
                [63, 42, 12],
                "Colour near the centre.",
            ),
            colour_spec(
                "colour_b",
                "Outer colour",
                [22, 12, 63],
                "Colour at the edge.",
            ),
            number_spec(
                "tightness",
                "Tightness",
                0.0,
                4.0,
                0.05,
                1.2,
                "How many radians the arm winds per unit radius.",
            ),
            number_spec(
                "arm_width",
                "Arm width",
                0.05,
                1.5,
                0.01,
                0.42,
                "Angular half-width of the arm.",
            ),
            number_spec(
                "speed",
                "Rotation",
                0.0,
                1.0,
                0.01,
                0.18,
                "Revolutions per second.",
            ),
            number_spec("arms", "Arms", 1.0, 6.0, 1.0, 2.0, "Number of arms."),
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
            "colour_a" => Some(ParamValue::Colour(self.colour_a)),
            "colour_b" => Some(ParamValue::Colour(self.colour_b)),
            "tightness" => Some(ParamValue::Number(self.tightness)),
            "arm_width" => Some(ParamValue::Number(self.arm_width)),
            "speed" => Some(ParamValue::Number(self.speed)),
            "arms" => Some(ParamValue::Number(self.arms as f32)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour_a", ParamValue::Colour(c)) => self.colour_a = c,
            ("colour_b", ParamValue::Colour(c)) => self.colour_b = c,
            ("tightness", ParamValue::Number(n)) => self.tightness = n,
            ("arm_width", ParamValue::Number(n)) => self.arm_width = n,
            ("speed", ParamValue::Number(n)) => self.speed = n,
            ("arms", ParamValue::Number(n)) => self.arms = n.round().clamp(1.0, 6.0) as u32,
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let t = ctx.elapsed_s as f32;
        let ca = Rgba::from_rgb63(self.colour_a);
        let cb = Rgba::from_rgb63(self.colour_b);
        let k = self.brightness;
        let (w, h) = (out.width, out.height);
        for y in 0..h {
            for x in 0..w {
                let (px, py) = unit(x, y, w, h);
                let a = self.arm(px, py, t);
                let r = ((px * px + py * py).sqrt() * 1.7).clamp(0.0, 1.0);
                let c = Rgba::lerp(ca, cb, r);
                out.set(x, y, Rgba::new(c.r * a * k, c.g * a * k, c.b * a * k, a));
            }
        }
        Ok(())
    }
}
