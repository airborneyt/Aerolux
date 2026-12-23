//! src-tauri/src/ambience/generation.rs
//! deterministic candidate generation

use super::grammar::{GrammarLayer, GrammarProgram, GENERATORS, MAX_SPEED};

#[derive(Clone, Debug)]
pub struct GenerationConstraints {
    pub max_layers: u32,
    pub max_speed: f32,
    pub sync_mode: String,
}

impl Default for GenerationConstraints {
    fn default() -> Self {
        Self {
            max_layers: 3,
            max_speed: 1.2,
            sync_mode: "auto".to_string(),
        }
    }
}

/// SplitMix64
struct Rng(u64);

impl Rng {
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn below(&mut self, n: u64) -> u64 {
        if n == 0 {
            0
        } else {
            self.next_u64() % n
        }
    }
    /// uniform f32 in `lo..hi`
    fn range(&mut self, lo: f32, hi: f32) -> f32 {
        let unit = (self.next_u64() >> 40) as f32 / (1u64 << 24) as f32;
        lo + (hi - lo) * unit.clamp(0.0, 1.0)
    }
    fn pick<'a>(&mut self, options: &[&'a str]) -> &'a str {
        options[(self.next_u64() % options.len() as u64) as usize]
    }
    fn chance(&mut self, p: f32) -> bool {
        self.range(0.0, 1.0) < p
    }
}

const PALETTES: [[[u8; 3]; 3]; 6] = [
    [[10, 26, 63], [63, 16, 44], [63, 50, 14]],
    [[8, 40, 45], [20, 34, 58], [48, 58, 63]],
    [[40, 8, 20], [63, 30, 10], [63, 55, 25]],
    [[5, 20, 40], [10, 50, 55], [30, 63, 60]],
    [[30, 10, 50], [55, 20, 63], [63, 40, 55]],
    [[15, 15, 15], [40, 40, 45], [63, 63, 63]],
];

/// generates one candidate program for `seed` that is validated
pub fn generate_candidate(seed: u64, constraints: &GenerationConstraints) -> GrammarProgram {
    let max_layers = constraints.max_layers.clamp(1, 3) as usize;
    let max_speed = if constraints.max_speed.is_finite() {
        constraints.max_speed.clamp(0.05, MAX_SPEED)
    } else {
        1.2
    };
    let mut rng = Rng(seed ^ 0xA170_BEEF_5EED_u64.wrapping_mul(0x9E37_79B9));
    let layer_count = 1 + rng.below(max_layers as u64) as usize;
    let mut layers = Vec::with_capacity(layer_count);
    for _ in 0..layer_count {
        let kind = rng.pick(GENERATORS).to_string();
        let mut layer = GrammarLayer::new(&kind);
        layer.speed = rng.range(0.1, max_speed);
        layer.frequency = rng.range(0.6, 5.0);
        layer.intensity = rng.range(0.4, 1.2);
        layer.scale = rng.range(0.12, 1.2);
        layer.direction_deg = [-90.0, -45.0, 0.0, 45.0, 90.0, 135.0, 180.0][rng.below(7) as usize];
        layer.anchors = rng.range(3.0, 12.0) as u32;
        layer.distribution = rng.pick(&["grid", "ring", "scatter"]).to_string();
        layer.invert = rng.chance(0.3);
        layer.phase = rng.range(0.0, 1.0);
        layer.movement_amount = rng.range(0.1, 0.9);
        layer.movement_direction = rng.range(-1.0, 1.0);
        layer.symmetry = if rng.chance(0.45) {
            rng.pick(&["mirror_x", "mirror_y", "quad"]).to_string()
        } else {
            "none".to_string()
        };
        layer.symmetry_amount = if layer.symmetry == "none" {
            0.0
        } else {
            rng.range(0.3, 1.0)
        };
        layer.repetition = if rng.chance(0.25) {
            rng.range(2.0, 4.0) as u32
        } else {
            1
        };
        layer.sync_amount = match constraints.sync_mode.as_str() {
            "free" => 0.0,
            "beat" => rng.range(0.7, 1.0),
            _ => rng.range(0.0, 1.0),
        };
        layer.colour_transition = rng.pick(&["cycle", "cycle", "pulse", "static"]).to_string();
        layer.colour_speed = rng.range(0.05, 1.0);
        layer.blend = rng
            .pick(&["add", "add", "screen", "normal", "max"])
            .to_string();
        layer.opacity = rng.range(0.5, 1.0);
        let pal = PALETTES[rng.below(PALETTES.len() as u64) as usize];
        let rot = rng.below(3) as usize;
        layer.colour_a = pal[rot % 3];
        layer.colour_b = pal[(rot + 1) % 3];
        layer.colour_c = pal[(rot + 2) % 3];
        layers.push(layer);
    }
    let program = GrammarProgram {
        grammar: super::grammar::GRAMMAR_VERSION,
        name: format!("Generated {:x}", seed),
        seed,
        layers,
    };
    match program.validate() {
        Ok(()) => program,
        Err(_) => GrammarProgram::safe_default(),
    }
}
