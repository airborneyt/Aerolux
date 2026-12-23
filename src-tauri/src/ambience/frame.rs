//! src-tauri/src/ambience/frames.rs
//! device-independent canvas frames

pub const GRID: usize = 10;

#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub struct Rgba {
    pub r: f32,
    pub g: f32,
    pub b: f32,
    pub a: f32,
}

impl Rgba {
    pub const BLACK: Rgba = Rgba {
        r: 0.0,
        g: 0.0,
        b: 0.0,
        a: 1.0,
    };
    pub const CLEAR: Rgba = Rgba {
        r: 0.0,
        g: 0.0,
        b: 0.0,
        a: 0.0,
    };

    pub const fn new(r: f32, g: f32, b: f32, a: f32) -> Self {
        Self { r, g, b, a }
    }

    /// builds an opaque linear colour from a device RGB63 triple
    pub fn from_rgb63(rgb: [u8; 3]) -> Self {
        Self {
            r: srgb_to_linear(rgb[0].min(63) as f32 / 63.0),
            g: srgb_to_linear(rgb[1].min(63) as f32 / 63.0),
            b: srgb_to_linear(rgb[2].min(63) as f32 / 63.0),
            a: 1.0,
        }
    }

    /// encodes to RGB63 for the device
    pub fn to_rgb63(self) -> [u8; 3] {
        let enc = |c: f32| -> u8 {
            let v = linear_to_srgb(c.clamp(0.0, 1.0)) * 63.0;
            (v.round() as i32).clamp(0, 63) as u8
        };
        [enc(self.r), enc(self.g), enc(self.b)]
    }

    pub fn lerp(a: Rgba, b: Rgba, t: f32) -> Rgba {
        let t = t.clamp(0.0, 1.0);
        Rgba {
            r: a.r + (b.r - a.r) * t,
            g: a.g + (b.g - a.g) * t,
            b: a.b + (b.b - a.b) * t,
            a: a.a + (b.a - a.a) * t,
        }
    }
}

/// sRGB electro-optical transfer function (encoded -> linear)
pub fn srgb_to_linear(c: f32) -> f32 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

/// inverse of [`srgb_to_linear`] (linear -> encoded)
pub fn linear_to_srgb(c: f32) -> f32 {
    if c <= 0.003_130_8 {
        c * 12.92
    } else {
        1.055 * c.powf(1.0 / 2.4) - 0.055
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Frame {
    pub width: usize,
    pub height: usize,
    pixels: Vec<Rgba>,
}

impl Frame {
    /// A fully transparent frame.
    pub fn new(width: usize, height: usize) -> Self {
        Self::filled(width, height, Rgba::CLEAR)
    }

    pub fn filled(width: usize, height: usize, colour: Rgba) -> Self {
        Self {
            width,
            height,
            pixels: vec![colour; width * height],
        }
    }

    #[inline]
    pub fn index(&self, x: usize, y: usize) -> usize {
        y * self.width + x
    }

    /// panics if out of bounds
    #[inline]
    pub fn get(&self, x: usize, y: usize) -> Rgba {
        self.pixels[self.index(x, y)]
    }

    #[inline]
    pub fn set(&mut self, x: usize, y: usize, colour: Rgba) {
        let i = self.index(x, y);
        self.pixels[i] = colour;
    }

    pub fn pixels(&self) -> &[Rgba] {
        &self.pixels
    }

    pub fn pixels_mut(&mut self) -> &mut [Rgba] {
        &mut self.pixels
    }

    /// scales colour channels (not alpha). used for fades
    pub fn scale_rgb(&mut self, k: f32) {
        for p in &mut self.pixels {
            p.r *= k;
            p.g *= k;
            p.b *= k;
        }
    }
}
