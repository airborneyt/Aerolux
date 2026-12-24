//! src-tauri/src/ambience/modes/solid.rs
//! solid light: one colour, or a two-colour ramp

use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "solid";
const SHAPES: &[&str] = &["solid", "vertical", "horizontal"];

pub struct SolidLight {
    colour_a: [u8; 3],
    colour_b: [u8; 3],
    shape: String,
    brightness: f32,
}

impl Default for SolidLight {
    fn default() -> Self {
        Self {
            colour_a: [63, 40, 20],
            colour_b: [20, 10, 63],
            shape: "solid".into(),
            brightness: 1.0,
        }
    }
}

impl AmbienceMode for SolidLight {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Solid Light"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            ParamSpec {
                key: "colour_a",
                label: "Colour",
                kind: ParamKind::Colour,
                default: ParamValue::Colour([63, 40, 20]),
                hint: "Main colour. Used alone for a solid field.",
            },
            ParamSpec {
                key: "colour_b",
                label: "Second colour",
                kind: ParamKind::Colour,
                default: ParamValue::Colour([20, 10, 63]),
                hint: "End colour for gradient shapes.",
            },
            ParamSpec {
                key: "shape",
                label: "Shape",
                kind: ParamKind::Choice { options: SHAPES },
                default: ParamValue::Choice("solid".into()),
                hint: "Solid uses one colour; the others ramp between both.",
            },
            ParamSpec {
                key: "brightness",
                label: "Brightness",
                kind: ParamKind::Number {
                    min: 0.0,
                    max: 1.0,
                    step: 0.01,
                },
                default: ParamValue::Number(1.0),
                hint: "Output ceiling.",
            },
        ]
    }

    fn param(&self, key: &str) -> Option<ParamValue> {
        match key {
            "colour_a" => Some(ParamValue::Colour(self.colour_a)),
            "colour_b" => Some(ParamValue::Colour(self.colour_b)),
            "shape" => Some(ParamValue::Choice(self.shape.clone())),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour_a", ParamValue::Colour(c)) => self.colour_a = c,
            ("colour_b", ParamValue::Colour(c)) => self.colour_b = c,
            ("shape", ParamValue::Choice(s)) => self.shape = s,
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, _ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let a = Rgba::from_rgb63(self.colour_a);
        let b = Rgba::from_rgb63(self.colour_b);
        let k = self.brightness;
        let (w, h) = (out.width, out.height);
        let span_x = (w.max(2) - 1) as f32;
        let span_y = (h.max(2) - 1) as f32;

        for y in 0..h {
            for x in 0..w {
                let c = match self.shape.as_str() {
                    "vertical" => Rgba::lerp(a, b, y as f32 / span_y),
                    "horizontal" => Rgba::lerp(a, b, x as f32 / span_x),
                    _ => a,
                };
                out.set(x, y, Rgba::new(c.r * k, c.g * k, c.b * k, 1.0));
            }
        }
        Ok(())
    }
}
