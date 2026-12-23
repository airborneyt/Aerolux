//! src-tauri/src/ambience/compositor.rs
//! combines layer frames bottom to top

use super::blend::{blend_pixel, BlendMode};
use super::frame::Frame;

pub struct LayerInput<'a> {
    pub frame: &'a Frame,
    pub blend: BlendMode,
    pub opacity: f32,
}

pub struct Composite {
    pub frame: Frame,
}

/// composites `layers` (index 0 is the bottom layer) onto a transparent canvas
pub fn composite(width: usize, height: usize, layers: &[LayerInput]) -> Composite {
    let mut out = Frame::new(width, height);

    for layer in layers.iter() {
        if layer.frame.width != width || layer.frame.height != height {
            continue;
        }
        if layer.opacity <= 0.0 {
            continue;
        }
        for (dst, src) in out.pixels_mut().iter_mut().zip(layer.frame.pixels()) {
            *dst = blend_pixel(layer.blend, *dst, *src, layer.opacity);
        }
    }

    Composite { frame: out }
}
