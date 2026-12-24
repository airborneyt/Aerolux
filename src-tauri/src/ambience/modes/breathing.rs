//! src-tauri/src/ambience/modes/breathing.rs
//! breathing: a smooth periodic brightness envelope

use std::f32::consts::TAU;

use super::common::{colour_spec, number_spec, smoothstep};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "breathing";

pub struct Breathing {
    colour: [u8; 3],
    period_s: f32,
    min_brightness: f32,
    max_brightness: f32,
    brightness: f32,
}

impl Default for Breathing {
    fn default() -> Self {
        Self {
            colour: [63, 48, 24],
            period_s: 12.0,
            min_brightness: 0.08,
            max_brightness: 1.0,
            brightness: 1.0,
        }
    }
}

impl Breathing {
    pub fn envelope(&self, t: f32) -> f32 {
        let (lo, hi) = (
            self.min_brightness.min(self.max_brightness),
            self.min_brightness.max(self.max_brightness),
        );
        let f = 1.0 / self.period_s.max(0.01);
        let k = (1.0 - (TAU * f * t).cos()) * 0.5;
        lo + (hi - lo) * k
    }
}

impl AmbienceMode for Breathing {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Breathing"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec(
                "colour",
                "Colour",
                [63, 48, 24],
                "The colour that breathes.",
            ),
            number_spec(
                "period_s",
                "Period",
                2.0,
                120.0,
                0.5,
                12.0,
                "Seconds for one full breath.",
            ),
            number_spec(
                "min_brightness",
                "Minimum",
                0.0,
                1.0,
                0.01,
                0.08,
                "Dim end of the breath.",
            ),
            number_spec(
                "max_brightness",
                "Maximum",
                0.0,
                1.0,
                0.01,
                1.0,
                "Bright end of the breath.",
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
            "period_s" => Some(ParamValue::Number(self.period_s)),
            "min_brightness" => Some(ParamValue::Number(self.min_brightness)),
            "max_brightness" => Some(ParamValue::Number(self.max_brightness)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour", ParamValue::Colour(c)) => self.colour = c,
            ("period_s", ParamValue::Number(n)) => self.period_s = n,
            ("min_brightness", ParamValue::Number(n)) => self.min_brightness = n,
            ("max_brightness", ParamValue::Number(n)) => self.max_brightness = n,
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let k = self.envelope(ctx.elapsed_s as f32) * self.brightness;
        let c = Rgba::from_rgb63(self.colour);
        let lit = Rgba::new(c.r * k, c.g * k, c.b * k, 1.0);
        let h = out.height.max(2) - 1;
        for y in 0..out.height {
            let v = 0.82 + 0.18 * smoothstep(y as f32 / h as f32);
            let row = Rgba::new(lit.r * v, lit.g * v, lit.b * v, 1.0);
            for x in 0..out.width {
                out.set(x, y, row);
            }
        }
        Ok(())
    }
}
