//! src-tauri/src/ambience/modes/starfield.rs
//! starfield: a quiet field of twinkling stars

use super::common::{colour_spec, hash01, number_spec, smoothstep};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "starfield";

pub struct Starfield {
    colour: [u8; 3],
    density: f32,
    speed: f32,
    seed: u32,
    brightness: f32,
}

impl Default for Starfield {
    fn default() -> Self {
        Self {
            colour: [63, 58, 48],
            density: 0.28,
            speed: 0.35,
            seed: 11,
            brightness: 1.0,
        }
    }
}

impl Starfield {
    fn star(&self, x: usize, y: usize, t: f32) -> f32 {
        let h = hash01(x as f32, y as f32, self.seed);
        if h >= self.density.max(0.0) {
            return 0.0;
        }
        let phase = h * 12.0;
        let twinkle = 0.55 + 0.45 * (t * (0.35 + self.speed) + phase).sin();
        let magnitude = 0.35 + 0.65 * hash01(x as f32 + 0.5, y as f32, self.seed ^ 0x9e37_79b9);
        (twinkle * magnitude).clamp(0.0, 1.0)
    }
}

impl AmbienceMode for Starfield {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Starfield"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec("colour", "Star colour", [63, 58, 48], "Tint of the stars."),
            number_spec(
                "density",
                "Density",
                0.0,
                1.0,
                0.01,
                0.28,
                "Share of cells that can hold a star.",
            ),
            number_spec(
                "speed",
                "Twinkle",
                0.0,
                1.0,
                0.01,
                0.35,
                "How quickly stars pulse.",
            ),
            number_spec(
                "seed",
                "Seed",
                0.0,
                999.0,
                1.0,
                11.0,
                "Changes the star pattern.",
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
            "density" => Some(ParamValue::Number(self.density)),
            "speed" => Some(ParamValue::Number(self.speed)),
            "seed" => Some(ParamValue::Number(self.seed as f32)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour", ParamValue::Colour(c)) => self.colour = c,
            ("density", ParamValue::Number(n)) => self.density = n,
            ("speed", ParamValue::Number(n)) => self.speed = n,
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
        for y in 0..out.height {
            for x in 0..out.width {
                let s = self.star(x, y, t);
                let a = smoothstep(s);
                out.set(x, y, Rgba::new(c.r * a * k, c.g * a * k, c.b * a * k, a));
            }
        }
        Ok(())
    }
}
