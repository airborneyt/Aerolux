//! src-tauri/src/ambience/modes/rainfall.rs
//! rainfall: diagonal streaks crossing the canvas

use super::common::{colour_spec, hash01, number_spec, unit};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "rainfall";

pub struct Rainfall {
    colour: [u8; 3],
    speed: f32,
    density: f32,
    length: f32,
    angle_deg: f32,
    seed: u32,
    brightness: f32,
}

impl Default for Rainfall {
    fn default() -> Self {
        Self {
            colour: [40, 50, 63],
            speed: 0.4,
            density: 0.35,
            length: 0.3,
            angle_deg: 96.0,
            seed: 5,
            brightness: 1.0,
        }
    }
}

impl Rainfall {
    fn drop(&self, px: f32, py: f32, t: f32) -> f32 {
        let theta = self.angle_deg.to_radians();
        let (sin, cos) = theta.sin_cos();
        let along = px * cos + py * sin;
        let across = -px * sin + py * cos;

        let lane = across.round() as i32;
        if hash01(lane as f32, 0.0, self.seed) > self.density {
            return 0.0;
        }

        let phase = hash01(lane as f32, 1.0, self.seed);
        let travel =
            t * (0.08 + self.speed * 0.5) * (0.7 + 0.6 * hash01(lane as f32, 2.0, self.seed));
        let head = (phase * 1.4 + travel).rem_euclid(1.4);
        let distance = (head - (along + 0.7)).rem_euclid(1.4);
        let tail = self.length * (0.5 + 0.5 * hash01(lane as f32, 3.0, self.seed));
        if distance > tail {
            return 0.0;
        }
        (1.0 - distance / tail.max(1e-4)).clamp(0.0, 1.0)
    }
}

impl AmbienceMode for Rainfall {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Rainfall"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec(
                "colour",
                "Rain colour",
                [40, 50, 63],
                "Tint of the streaks.",
            ),
            number_spec(
                "speed",
                "Speed",
                0.0,
                1.0,
                0.01,
                0.4,
                "How fast the rain falls.",
            ),
            number_spec(
                "density",
                "Density",
                0.0,
                1.0,
                0.01,
                0.35,
                "Share of lanes carrying rain.",
            ),
            number_spec(
                "length",
                "Streak length",
                0.02,
                0.9,
                0.01,
                0.3,
                "Length of the trail behind a drop.",
            ),
            number_spec(
                "angle_deg",
                "Direction",
                0.0,
                360.0,
                1.0,
                96.0,
                "Fall direction in degrees.",
            ),
            number_spec(
                "seed",
                "Seed",
                0.0,
                999.0,
                1.0,
                5.0,
                "Changes the drop pattern.",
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
            "density" => Some(ParamValue::Number(self.density)),
            "length" => Some(ParamValue::Number(self.length)),
            "angle_deg" => Some(ParamValue::Number(self.angle_deg)),
            "seed" => Some(ParamValue::Number(self.seed as f32)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour", ParamValue::Colour(c)) => self.colour = c,
            ("speed", ParamValue::Number(n)) => self.speed = n,
            ("density", ParamValue::Number(n)) => self.density = n,
            ("length", ParamValue::Number(n)) => self.length = n,
            ("angle_deg", ParamValue::Number(n)) => self.angle_deg = n,
            ("seed", ParamValue::Number(n)) => self.seed = n.round().max(0.0) as u32,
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
                let a = self.drop(px, py, t);
                out.set(x, y, Rgba::new(c.r * a * k, c.g * a * k, c.b * a * k, a));
            }
        }
        Ok(())
    }
}
