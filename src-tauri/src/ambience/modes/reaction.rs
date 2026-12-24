//! src-tauri/src/ambience/modes/reaction.rs
//! gray-scott reaction-diffusion

use super::common::{colour_spec, hash01, number_spec, smoothstep};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "reaction-diffusion";
const MAX_STEPS: usize = 40;

pub struct ReactionDiffusion {
    colour_a: [u8; 3],
    colour_b: [u8; 3],
    feed: f32,
    kill: f32,
    diffusion_a: f32,
    diffusion_b: f32,
    steps_per_second: f32,
    seed: u32,
    brightness: f32,

    a: Vec<f32>,
    b: Vec<f32>,
    width: usize,
    height: usize,
    next_step: Option<f64>,
}

impl Default for ReactionDiffusion {
    fn default() -> Self {
        Self {
            colour_a: [10, 24, 40],
            colour_b: [40, 63, 55],
            feed: 0.037,
            kill: 0.06,
            diffusion_a: 1.0,
            diffusion_b: 0.5,
            steps_per_second: 8.0,
            seed: 3,
            brightness: 1.0,
            a: Vec::new(),
            b: Vec::new(),
            width: 0,
            height: 0,
            next_step: None,
        }
    }
}

impl ReactionDiffusion {
    fn seed_grid(&mut self, w: usize, h: usize, now: f64) {
        self.width = w;
        self.height = h;
        let n = w * h;
        self.a = vec![1.0; n];
        self.b = Vec::with_capacity(n);
        for y in 0..h {
            for x in 0..w {
                let v = hash01(x as f32, y as f32, self.seed);
                self.b.push(if v < 0.16 { 0.9 } else { v * 0.02 });
            }
        }
        self.next_step = Some(now + 1.0 / self.steps_per_second.max(0.01) as f64);
    }

    fn lap(&self, grid: &[f32], x: usize, y: usize) -> f32 {
        let w = self.width as i32;
        let h = self.height as i32;
        let at = |dx: i32, dy: i32| -> f32 {
            let nx = (x as i32 + dx).rem_euclid(w) as usize;
            let ny = (y as i32 + dy).rem_euclid(h) as usize;
            grid[ny * self.width + nx]
        };
        let orthogonal = at(-1, 0) + at(1, 0) + at(0, -1) + at(0, 1);
        let diagonal = at(-1, -1) + at(1, -1) + at(-1, 1) + at(1, 1);
        orthogonal * 0.2 + diagonal * 0.05 - grid[y * self.width + x]
    }

    fn step(&mut self) {
        let (da, db, feed, kill) = (self.diffusion_a, self.diffusion_b, self.feed, self.kill);
        let mut next_a = self.a.clone();
        let mut next_b = self.b.clone();
        for y in 0..self.height {
            for x in 0..self.width {
                let i = y * self.width + x;
                let a = self.a[i];
                let b = self.b[i];
                let reaction = a * b * b;
                next_a[i] = (a + (da * self.lap(&self.a, x, y) - reaction + feed * (1.0 - a)))
                    .clamp(0.0, 1.0);
                next_b[i] = (b + (db * self.lap(&self.b, x, y) + reaction - (kill + feed) * b))
                    .clamp(0.0, 1.0);
            }
        }
        self.a = next_a;
        self.b = next_b;
    }

    fn advance(&mut self, now: f64) {
        let Some(mut due) = self.next_step else {
            return;
        };
        let interval = 1.0 / self.steps_per_second.max(0.01) as f64;
        let mut steps = 0;
        while now >= due && steps < MAX_STEPS {
            self.step();
            due += interval;
            steps += 1;
        }
        if steps == MAX_STEPS && now >= due {
            due = now + interval;
        }
        self.next_step = Some(due);
    }
}

impl AmbienceMode for ReactionDiffusion {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Reaction Diffusion"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec(
                "colour_a",
                "Empty colour",
                [10, 24, 40],
                "Colour where the medium is quiet.",
            ),
            colour_spec(
                "colour_b",
                "Pattern colour",
                [40, 63, 55],
                "Colour of the chemical pattern.",
            ),
            number_spec(
                "feed",
                "Feed",
                0.01,
                0.09,
                0.001,
                0.037,
                "Rate the medium is replenished.",
            ),
            number_spec(
                "kill",
                "Kill",
                0.045,
                0.07,
                0.001,
                0.06,
                "Rate the medium is removed.",
            ),
            number_spec(
                "diffusion_a",
                "Diffusion A",
                0.2,
                1.0,
                0.01,
                1.0,
                "Spread of the first chemical.",
            ),
            number_spec(
                "diffusion_b",
                "Diffusion B",
                0.1,
                0.8,
                0.01,
                0.5,
                "Spread of the second chemical.",
            ),
            number_spec(
                "steps_per_second",
                "Speed",
                0.5,
                30.0,
                0.5,
                8.0,
                "Simulation steps per second.",
            ),
            number_spec(
                "seed",
                "Seed",
                0.0,
                999.0,
                1.0,
                3.0,
                "Changes the starting pattern.",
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
            "colour_a" => Some(ParamValue::Colour(self.colour_a)),
            "colour_b" => Some(ParamValue::Colour(self.colour_b)),
            "feed" => Some(ParamValue::Number(self.feed)),
            "kill" => Some(ParamValue::Number(self.kill)),
            "diffusion_a" => Some(ParamValue::Number(self.diffusion_a)),
            "diffusion_b" => Some(ParamValue::Number(self.diffusion_b)),
            "steps_per_second" => Some(ParamValue::Number(self.steps_per_second)),
            "seed" => Some(ParamValue::Number(self.seed as f32)),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour_a", ParamValue::Colour(c)) => self.colour_a = c,
            ("colour_b", ParamValue::Colour(c)) => self.colour_b = c,
            ("feed", ParamValue::Number(n)) => self.feed = n,
            ("kill", ParamValue::Number(n)) => self.kill = n,
            ("diffusion_a", ParamValue::Number(n)) => self.diffusion_a = n,
            ("diffusion_b", ParamValue::Number(n)) => self.diffusion_b = n,
            ("steps_per_second", ParamValue::Number(n)) => self.steps_per_second = n,
            ("seed", ParamValue::Number(n)) => {
                self.seed = n.round().max(0.0) as u32;
                self.a.clear();
                self.b.clear();
                self.next_step = None;
            }
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let now = ctx.elapsed_s;
        if self.a.is_empty() || self.width != out.width || self.height != out.height {
            self.seed_grid(out.width, out.height, now);
        }
        self.advance(now);

        let ca = Rgba::from_rgb63(self.colour_a);
        let cb = Rgba::from_rgb63(self.colour_b);
        let k = self.brightness;
        for y in 0..out.height {
            for x in 0..out.width {
                let b = self.b[y * out.width + x];
                let mix = smoothstep((b * 2.2).clamp(0.0, 1.0));
                let a = smoothstep((b * 2.4).clamp(0.0, 1.0));
                let c = Rgba::lerp(ca, cb, mix);
                out.set(x, y, Rgba::new(c.r * k, c.g * k, c.b * k, a));
            }
        }
        Ok(())
    }
}
