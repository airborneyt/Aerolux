//! src-tauri/src/ambience/mode.rs
//! the mode contract

use super::frame::Frame;
use super::intention::VisualIntention;
use super::palette::doc::PaletteDoc;
use crate::audio::AudioFeatures;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ModeKind {
    Generative,
    AudioDriven,
}

impl ModeKind {
    pub fn as_str(self) -> &'static str {
        match self {
            ModeKind::Generative => "generative",
            ModeKind::AudioDriven => "audio",
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum ParamValue {
    Number(f32),
    Choice(String),
    Colour([u8; 3]),
}

#[derive(Clone, Debug, PartialEq)]
pub enum ParamKind {
    Number {
        min: f32,
        max: f32,
        step: f32,
    },
    Choice {
        options: &'static [&'static str],
    },
    Colour,
    Text,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ParamSpec {
    pub key: &'static str,
    pub label: &'static str,
    pub kind: ParamKind,
    pub default: ParamValue,
    pub hint: &'static str,
}

/// per-frame context
#[derive(Clone, Debug, PartialEq)]
pub struct RenderCtx {
    pub width: usize,
    pub height: usize,
    pub elapsed_s: f64,
    pub utc_unix_s: f64,
    /// visual intention (music-to-visual mapping) when mapping is enabled
    pub intention: Option<VisualIntention>,
}

pub trait AmbienceMode: Send {
    fn id(&self) -> &'static str;
    fn label(&self) -> &'static str;
    fn kind(&self) -> ModeKind;
    /// bump when the parameter schema changes meaning
    fn version(&self) -> u32 {
        1
    }
    fn schema(&self) -> Vec<ParamSpec>;
    fn param(&self, key: &str) -> Option<ParamValue>;
    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String>;
    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String>;
    fn render_audio(
        &mut self,
        ctx: &RenderCtx,
        _audio: &AudioFeatures,
        out: &mut Frame,
    ) -> Result<(), String> {
        self.render(ctx, out)
    }
    fn palette_doc(&self) -> Option<PaletteDoc> {
        None
    }
    fn set_palette_doc(&mut self, _doc: PaletteDoc) -> Result<(), String> {
        Err("this mode has no palette".into())
    }
    fn day_strip(&self, _utc_midnight: f64, _samples: usize) -> Option<Vec<[u8; 3]>> {
        None
    }
}

pub fn validate(spec: &ParamSpec, value: &ParamValue) -> Result<ParamValue, String> {
    match (&spec.kind, value) {
        (ParamKind::Number { min, max, .. }, ParamValue::Number(n)) => {
            if !n.is_finite() {
                return Err(format!("{}: value must be finite", spec.key));
            }
            Ok(ParamValue::Number(n.clamp(*min, *max)))
        }
        (ParamKind::Choice { options }, ParamValue::Choice(s)) => {
            if options.contains(&s.as_str()) {
                Ok(value.clone())
            } else {
                Err(format!("{}: '{}' is not one of {:?}", spec.key, s, options))
            }
        }
        (ParamKind::Colour, ParamValue::Colour(c)) => Ok(ParamValue::Colour([
            c[0].min(63),
            c[1].min(63),
            c[2].min(63),
        ])),
        (ParamKind::Text, ParamValue::Choice(s)) => {
            if s.chars().count() > 16_384 {
                Err(format!("{}: text exceeds 16384 characters", spec.key))
            } else {
                Ok(ParamValue::Choice(s.clone()))
            }
        }
        _ => Err(format!("{}: value type does not match parameter", spec.key)),
    }
}

pub fn validate_for_key(
    schema: &[ParamSpec],
    key: &str,
    value: &ParamValue,
) -> Result<ParamValue, String> {
    let spec = schema
        .iter()
        .find(|s| s.key == key)
        .ok_or_else(|| format!("unknown parameter '{key}'"))?;
    validate(spec, value)
}
