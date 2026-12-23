// src-tauri/src/ambience/sysex.rs

use super::frame::{Frame, GRID};
use super::stage::DeviceView;
use std::collections::HashMap;

/// pads per SysEx message
pub const ADDRESSABLE_CELLS: usize = 98;

pub fn pad_for_cell(x: usize, y: usize) -> Option<u8> {
    if x >= GRID || y >= GRID {
        return None;
    }
    crate::launchpad::model::led_for_cell(
        crate::launchpad::LaunchpadModel::ProMk1,
        x as i16,
        y as i16,
    )
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PadColour {
    pub pad: u8,
    pub rgb: [u8; 3],
}

/// samples every addressable cell of a full canvas frame
pub fn sample_frame(frame: &Frame) -> Vec<PadColour> {
    if frame.width != GRID || frame.height != GRID {
        return Vec::new();
    }
    sample_frame_region(frame, 0, 0)
}

/// samples the `GRID`x`GRID` region at (`origin_x`, `origin_y`)
pub fn sample_frame_region(frame: &Frame, origin_x: usize, origin_y: usize) -> Vec<PadColour> {
    if origin_x + GRID > frame.width || origin_y + GRID > frame.height {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(ADDRESSABLE_CELLS);
    for y in 0..GRID {
        for x in 0..GRID {
            if let Some(pad) = pad_for_cell(x, y) {
                out.push(PadColour {
                    pad,
                    rgb: frame.get(origin_x + x, origin_y + y).to_rgb63(),
                });
            }
        }
    }
    out
}

/// samples a full canvas frame through a device view
pub fn sample_frame_view(frame: &Frame, view: &DeviceView) -> Vec<PadColour> {
    if frame.width != view.geometry.width || frame.height != view.geometry.height {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(ADDRESSABLE_CELLS);
    for y in 0..GRID {
        for x in 0..GRID {
            let Some(pad) = pad_for_cell(x, y) else {
                continue;
            };
            let Some((fx, fy)) = view.frame_cell(x, y) else {
                return Vec::new();
            };
            out.push(PadColour {
                pad,
                rgb: frame.get(fx, fy).to_rgb63(),
            });
        }
    }
    out
}

/// mark the pads that have differed from the previous frame
pub fn diff(last: &mut HashMap<u8, [u8; 3]>, next: &[PadColour]) -> Vec<PadColour> {
    let mut changed = Vec::new();
    for p in next {
        if last.get(&p.pad) != Some(&p.rgb) {
            last.insert(p.pad, p.rgb);
            changed.push(*p);
        }
    }
    changed
}
