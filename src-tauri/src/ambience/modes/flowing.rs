//! src-tauri/src/ambience/modes/flowing.rs
//! flowing gradients

use std::f32::consts::TAU;

use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "flowing";
const VARIANTS: &[&str] = &["drift", "linear", "radial"];

pub struct FlowingGradient {
    colours: [[u8; 3]; 3],
    speed: f32,
    detail: f32,
    angle: f32,
    warp: f32,
    brightness: f32,
    variant: String,
}

impl Default for FlowingGradient {
    fn default() -> Self {
        Self {
            colours: [[63, 20, 40], [10, 30, 63], [63, 50, 10]],
            speed: 0.05,
            detail: 1.0,
            angle: 0.0,
            warp: 0.5,
            brightness: 1.0,
            variant: "drift".into(),
        }
    }
}

/// smoothstep: eases each colour stop
fn smoothstep(f: f32) -> f32 {
    f * f * (3.0 - 2.0 * f)
}

impl FlowingGradient {
    /// colour at normalised canvas coordinates at time
    pub fn colour_at(&self, px: f32, py: f32, t: f32) -> Rgba {
        let lin = self.colours.map(Rgba::from_rgb63);
        let (sin_a, cos_a) = self.angle.to_radians().sin_cos();

        // position across the gradient axis
        let base = px * cos_a + py * sin_a;

        // domain warp: three slow waves drifting in their own directions
        let tt = t * self.speed;
        let d = self.detail;
        let wave = ((TAU * (d * px * 1.3 + tt * 0.7)).sin()
            + (TAU * (d * py * 0.9 - tt * 0.5)).sin()
            + (TAU * (d * (px + py) * 0.6 + tt * 0.4)).sin())
            / 3.0;

        let drift = t * self.speed * 0.25;
        let u = match self.variant.as_str() {
            "linear" => base + drift,
            "radial" => (px * px + py * py).sqrt() * 1.7 - drift,
            _ => base + wave * self.warp * 0.5 + drift,
        };

        // three colours cycle a -> b -> c -> a
        let phase = 3.0 * u.rem_euclid(1.0);
        let k = (phase.floor() as usize) % 3;
        let f = smoothstep(phase.fract());
        let c = Rgba::lerp(lin[k], lin[(k + 1) % 3], f);

        Rgba::new(
            c.r * self.brightness,
            c.g * self.brightness,
            c.b * self.brightness,
            1.0,
        )
    }
}

impl AmbienceMode for FlowingGradient {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Flowing Gradient"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            ParamSpec {
                key: "variant",
                label: "Flow",
                kind: ParamKind::Choice { options: VARIANTS },
                default: ParamValue::Choice("drift".into()),
                hint: "Drift wanders, Linear travels in one direction, Radial expands from the centre.",
            },
            colour_spec("colour_a", "Colour A", [63, 20, 40]),
            colour_spec("colour_b", "Colour B", [10, 30, 63]),
            colour_spec("colour_c", "Colour C", [63, 50, 10]),
            ParamSpec {
                key: "speed",
                label: "Speed",
                kind: ParamKind::Number { min: 0.0, max: 1.0, step: 0.01 },
                default: ParamValue::Number(0.05),
                hint: "How fast the colours travel. 0 holds still.",
            },
            ParamSpec {
                key: "detail",
                label: "Flow detail",
                kind: ParamKind::Number { min: 0.2, max: 4.0, step: 0.05 },
                default: ParamValue::Number(1.0),
                hint: "Scale of the warp. Low values give broad, slow bands.",
            },
            ParamSpec {
                key: "angle",
                label: "Direction",
                kind: ParamKind::Number { min: 0.0, max: 360.0, step: 1.0 },
                default: ParamValue::Number(0.0),
                hint: "Axis the colours run along.",
            },
            ParamSpec {
                key: "warp",
                label: "Warp",
                kind: ParamKind::Number { min: 0.0, max: 1.0, step: 0.01 },
                default: ParamValue::Number(0.5),
                hint: "How much the flow bends the bands. 0 is a straight gradient.",
            },
            ParamSpec {
                key: "brightness",
                label: "Brightness",
                kind: ParamKind::Number { min: 0.0, max: 1.0, step: 0.01 },
                default: ParamValue::Number(1.0),
                hint: "Output ceiling.",
            },
        ]
    }

    fn param(&self, key: &str) -> Option<ParamValue> {
        match key {
            "variant" => Some(ParamValue::Choice(self.variant.clone())),
            "colour_a" => Some(ParamValue::Colour(self.colours[0])),
            "colour_b" => Some(ParamValue::Colour(self.colours[1])),
            "colour_c" => Some(ParamValue::Colour(self.colours[2])),
            "speed" => Some(ParamValue::Number(self.speed)),
            "detail" => Some(ParamValue::Number(self.detail)),
            "angle" => Some(ParamValue::Number(self.angle)),
            "warp" => Some(ParamValue::Number(self.warp)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("variant", ParamValue::Choice(s)) => self.variant = s,
            ("colour_a", ParamValue::Colour(c)) => self.colours[0] = c,
            ("colour_b", ParamValue::Colour(c)) => self.colours[1] = c,
            ("colour_c", ParamValue::Colour(c)) => self.colours[2] = c,
            ("speed", ParamValue::Number(n)) => self.speed = n,
            ("detail", ParamValue::Number(n)) => self.detail = n,
            ("angle", ParamValue::Number(n)) => self.angle = n,
            ("warp", ParamValue::Number(n)) => self.warp = n,
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let (w, h) = (out.width, out.height);
        let span_x = (w.max(2) - 1) as f32;
        let span_y = (h.max(2) - 1) as f32;
        let t = ctx.elapsed_s as f32;
        for y in 0..h {
            for x in 0..w {
                let px = x as f32 / span_x - 0.5;
                let py = y as f32 / span_y - 0.5;
                out.set(x, y, self.colour_at(px, py, t));
            }
        }
        Ok(())
    }
}

fn colour_spec(key: &'static str, label: &'static str, default: [u8; 3]) -> ParamSpec {
    ParamSpec {
        key,
        label,
        kind: ParamKind::Colour,
        default: ParamValue::Colour(default),
        hint: "Full-colour stop.",
    }
}
