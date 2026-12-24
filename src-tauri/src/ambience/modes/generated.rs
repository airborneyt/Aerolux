//! src-tauri/src/ambience/modes/generated.rs

use crate::ambience::frame::Frame;
use crate::ambience::grammar::{self, GrammarProgram};
use crate::ambience::mode::{AmbienceMode, ModeKind, ParamKind, ParamSpec, ParamValue, RenderCtx};
use crate::audio::AudioFeatures;

pub const ID: &str = "generated";

pub struct Generated {
    program: GrammarProgram,
}

impl Default for Generated {
    fn default() -> Self {
        Self {
            program: GrammarProgram::safe_default(),
        }
    }
}

impl AmbienceMode for Generated {
    fn id(&self) -> &'static str {
        ID
    }
    fn label(&self) -> &'static str {
        "Generated"
    }
    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }
    fn version(&self) -> u32 {
        1
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![ParamSpec {
            key: "program_json",
            label: "Generated program",
            kind: ParamKind::Text,
            default: ParamValue::Choice(self.program.to_json()),
            hint: "A validated Visual Grammar program (JSON). Edit it in the Generative panel.",
        }]
    }

    fn param(&self, key: &str) -> Option<ParamValue> {
        match key {
            "program_json" => Some(ParamValue::Choice(self.program.to_json())),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        if key != "program_json" {
            return Err(format!("unknown parameter '{key}'"));
        }
        let ParamValue::Choice(text) = value else {
            return Err("program_json must be text".into());
        };
        let program = GrammarProgram::from_json(&text)?;
        self.program = program;
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        self.render_audio(ctx, &AudioFeatures::default(), out)
    }

    fn render_audio(
        &mut self,
        ctx: &RenderCtx,
        audio: &AudioFeatures,
        out: &mut Frame,
    ) -> Result<(), String> {
        grammar::render_program(&self.program, ctx, audio, out);
        Ok(())
    }
}
