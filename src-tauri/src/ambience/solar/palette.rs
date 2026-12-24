//! src-tauri/src/ambience/solar/palette.rs
//! elevation-keyed sky palette

use crate::ambience::frame::Rgba;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Keyframe {
    pub elevation_deg: f32,
    pub zenith: [u8; 3],
    pub horizon: [u8; 3],
}

pub fn default_keyframes() -> Vec<Keyframe> {
    vec![
        Keyframe {
            elevation_deg: 60.0,
            zenith: [18, 36, 63],
            horizon: [40, 52, 63],
        },
        Keyframe {
            elevation_deg: 20.0,
            zenith: [12, 28, 63],
            horizon: [48, 56, 58],
        },
        Keyframe {
            elevation_deg: 6.0,
            zenith: [10, 22, 56],
            horizon: [58, 50, 40],
        },
        Keyframe {
            elevation_deg: 0.0,
            zenith: [8, 16, 50],
            horizon: [63, 34, 16],
        },
        Keyframe {
            elevation_deg: -6.0,
            zenith: [5, 10, 36],
            horizon: [46, 16, 22],
        },
        Keyframe {
            elevation_deg: -12.0,
            zenith: [3, 6, 26],
            horizon: [14, 8, 34],
        },
        Keyframe {
            elevation_deg: -18.0,
            zenith: [2, 3, 16],
            horizon: [5, 6, 24],
        },
        Keyframe {
            elevation_deg: -24.0,
            zenith: [1, 2, 8],
            horizon: [2, 3, 12],
        },
    ]
}

#[derive(Clone, Debug, PartialEq)]
pub struct SkyPalette {
    keys: Vec<Keyframe>,
}

impl Default for SkyPalette {
    fn default() -> Self {
        Self {
            keys: default_keyframes(),
        }
    }
}

impl SkyPalette {
    pub fn new(mut keys: Vec<Keyframe>) -> Result<Self, String> {
        if keys.len() < 2 {
            return Err("a sky palette needs at least two keyframes".into());
        }
        if keys
            .iter()
            .any(|k| !k.elevation_deg.is_finite() || k.elevation_deg.abs() > 90.0)
        {
            return Err("keyframe elevations must be finite and within ±90".into());
        }
        keys.sort_by(|a, b| {
            b.elevation_deg
                .partial_cmp(&a.elevation_deg)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        if keys
            .windows(2)
            .any(|w| w[0].elevation_deg == w[1].elevation_deg)
        {
            return Err("keyframe elevations must be unique".into());
        }
        Ok(Self { keys })
    }

    pub fn keyframes(&self) -> &[Keyframe] {
        &self.keys
    }

    fn sample(&self, elevation_deg: f32) -> (Rgba, Rgba) {
        let first = &self.keys[0];
        if elevation_deg >= first.elevation_deg {
            return (
                Rgba::from_rgb63(first.zenith),
                Rgba::from_rgb63(first.horizon),
            );
        }
        let last = self.keys.last().expect("palette has at least two keys");
        if elevation_deg <= last.elevation_deg {
            return (
                Rgba::from_rgb63(last.zenith),
                Rgba::from_rgb63(last.horizon),
            );
        }
        for w in self.keys.windows(2) {
            let (a, b) = (&w[0], &w[1]);
            if elevation_deg <= a.elevation_deg && elevation_deg >= b.elevation_deg {
                let t = (a.elevation_deg - elevation_deg) / (a.elevation_deg - b.elevation_deg);
                let zen = Rgba::lerp(Rgba::from_rgb63(a.zenith), Rgba::from_rgb63(b.zenith), t);
                let hor = Rgba::lerp(Rgba::from_rgb63(a.horizon), Rgba::from_rgb63(b.horizon), t);
                return (zen, hor);
            }
        }
        (
            Rgba::from_rgb63(last.zenith),
            Rgba::from_rgb63(last.horizon),
        )
    }

    pub fn colour(&self, elevation_deg: f32, h: f32) -> Rgba {
        let (zen, hor) = self.sample(elevation_deg);
        Rgba::lerp(hor, zen, h.clamp(0.0, 1.0))
    }
}
