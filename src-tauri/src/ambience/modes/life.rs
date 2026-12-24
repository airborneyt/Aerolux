//! src-tauri/src/ambience/modes/life.rs
//! conway's game of life

use super::common::{colour_spec, hash01, number_spec};
use crate::ambience::frame::{Frame, Rgba};
use crate::ambience::mode::{
    validate_for_key, AmbienceMode, ModeKind, ParamKind, ParamSpec, ParamValue, RenderCtx,
};

pub const ID: &str = "life";
const MAX_STEPS: usize = 60;
const WRAP_OPTIONS: &[&str] = &["on", "off"];

pub struct Life {
    colour: [u8; 3],
    steps_per_second: f32,
    density: f32,
    seed: u32,
    wrap: bool,
    brightness: f32,

    board: Vec<bool>,
    width: usize,
    height: usize,
    next_step: Option<f64>,
}

impl Default for Life {
    fn default() -> Self {
        Self {
            colour: [20, 63, 34],
            steps_per_second: 3.0,
            density: 0.38,
            seed: 7,
            wrap: true,
            brightness: 1.0,
            board: Vec::new(),
            width: 0,
            height: 0,
            next_step: None,
        }
    }
}

impl Life {
    fn seed_board(&mut self, w: usize, h: usize, now: f64) {
        self.width = w;
        self.height = h;
        self.board = (0..h)
            .flat_map(|y| (0..w).map(move |x| (x, y)))
            .map(|(x, y)| hash01(x as f32, y as f32, self.seed) < self.density)
            .collect();
        self.next_step = Some(now + 1.0 / self.steps_per_second.max(0.01) as f64);
    }

    fn neighbours(&self, x: usize, y: usize) -> usize {
        let mut n = 0;
        for dy in -1i32..=1 {
            for dx in -1i32..=1 {
                if dx == 0 && dy == 0 {
                    continue;
                }
                let (nx, ny) = if self.wrap {
                    (
                        (x as i32 + dx).rem_euclid(self.width as i32) as usize,
                        (y as i32 + dy).rem_euclid(self.height as i32) as usize,
                    )
                } else {
                    let nx = x as i32 + dx;
                    let ny = y as i32 + dy;
                    if nx < 0 || ny < 0 || nx >= self.width as i32 || ny >= self.height as i32 {
                        continue;
                    }
                    (nx as usize, ny as usize)
                };
                if self.board[ny * self.width + nx] {
                    n += 1;
                }
            }
        }
        n
    }

    fn step(&mut self) {
        let mut next = vec![false; self.board.len()];
        for y in 0..self.height {
            for x in 0..self.width {
                let alive = self.board[y * self.width + x];
                let n = self.neighbours(x, y);
                next[y * self.width + x] = matches!((alive, n), (true, 2) | (true, 3) | (false, 3));
            }
        }
        self.board = next;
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

impl AmbienceMode for Life {
    fn id(&self) -> &'static str {
        ID
    }

    fn label(&self) -> &'static str {
        "Game of Life"
    }

    fn kind(&self) -> ModeKind {
        ModeKind::Generative
    }

    fn schema(&self) -> Vec<ParamSpec> {
        vec![
            colour_spec(
                "colour",
                "Cell colour",
                [20, 63, 34],
                "Colour of living cells.",
            ),
            number_spec(
                "steps_per_second",
                "Speed",
                0.2,
                20.0,
                0.1,
                3.0,
                "Generations per second.",
            ),
            number_spec(
                "density",
                "Seed density",
                0.0,
                1.0,
                0.01,
                0.38,
                "Chance a cell starts alive.",
            ),
            number_spec(
                "seed",
                "Seed",
                0.0,
                999.0,
                1.0,
                7.0,
                "Changes the starting pattern.",
            ),
            ParamSpec {
                key: "wrap",
                label: "Wrap edges",
                kind: ParamKind::Choice {
                    options: WRAP_OPTIONS,
                },
                default: ParamValue::Choice("on".into()),
                hint: "Edges join up, so the board is toroidal.",
            },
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
            "steps_per_second" => Some(ParamValue::Number(self.steps_per_second)),
            "density" => Some(ParamValue::Number(self.density)),
            "seed" => Some(ParamValue::Number(self.seed as f32)),
            "wrap" => Some(ParamValue::Choice(if self.wrap {
                "on".into()
            } else {
                "off".into()
            })),
            "brightness" => Some(ParamValue::Number(self.brightness)),
            _ => None,
        }
    }

    fn set_param(&mut self, key: &str, value: ParamValue) -> Result<(), String> {
        let valid = validate_for_key(&self.schema(), key, &value)?;
        match (key, valid) {
            ("colour", ParamValue::Colour(c)) => self.colour = c,
            ("steps_per_second", ParamValue::Number(n)) => self.steps_per_second = n,
            ("density", ParamValue::Number(n)) => {
                self.density = n;
                self.next_step = None;
                self.board.clear();
            }
            ("seed", ParamValue::Number(n)) => {
                self.seed = n.round().max(0.0) as u32;
                self.next_step = None;
                self.board.clear();
            }
            ("wrap", ParamValue::Choice(s)) => self.wrap = s == "on",
            ("brightness", ParamValue::Number(n)) => self.brightness = n,
            _ => return Err(format!("unhandled parameter '{key}'")),
        }
        Ok(())
    }

    fn render(&mut self, ctx: &RenderCtx, out: &mut Frame) -> Result<(), String> {
        let now = ctx.elapsed_s;
        if self.board.is_empty() || self.width != out.width || self.height != out.height {
            self.seed_board(out.width, out.height, now);
        }
        self.advance(now);

        let c = Rgba::from_rgb63(self.colour);
        let k = self.brightness;
        for y in 0..out.height {
            for x in 0..out.width {
                let alive = self.board.get(y * out.width + x).copied().unwrap_or(false);
                if alive {
                    out.set(x, y, Rgba::new(c.r * k, c.g * k, c.b * k, 1.0));
                } else {
                    out.set(x, y, Rgba::CLEAR);
                }
            }
        }
        Ok(())
    }
}
