//! src-tauri/src/ambience/palette/ramp.rs
//! colour ramp

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stop {
    pub position: f32,
    pub colour: [u8; 3],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ramp {
    stops: Vec<Stop>,
}

impl Ramp {
    pub fn new(mut stops: Vec<Stop>) -> Result<Self, String> {
        if stops.len() < 2 {
            return Err("a ramp needs at least two stops".into());
        }
        if stops
            .iter()
            .any(|s| !s.position.is_finite() || !(0.0..=1.0).contains(&s.position))
        {
            return Err("stop positions must be between 0 and 1".into());
        }
        stops.sort_by(|a, b| {
            a.position
                .partial_cmp(&b.position)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        if stops.windows(2).any(|w| w[0].position == w[1].position) {
            return Err("stop positions must be unique".into());
        }
        for s in &mut stops {
            s.colour = [
                s.colour[0].min(63),
                s.colour[1].min(63),
                s.colour[2].min(63),
            ];
        }
        Ok(Self { stops })
    }

    pub fn stops(&self) -> &[Stop] {
        &self.stops
    }
}
