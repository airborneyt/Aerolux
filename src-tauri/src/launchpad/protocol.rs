// src-tauri/src/launchpad/protocol.rs
//! SysEx encoders for lighting protocols

use serde::{Deserialize, Serialize};

use super::model::{cells, LaunchpadModel};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rgb6 {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Rgb6 {
    pub const BLACK: Self = Self { r: 0, g: 0, b: 0 };

    pub fn new(r: u8, g: u8, b: u8) -> Self {
        Self {
            r: r.min(63),
            g: g.min(63),
            b: b.min(63),
        }
    }

    pub fn from_array(rgb: [u8; 3]) -> Self {
        Self::new(rgb[0], rgb[1], rgb[2])
    }

    pub fn to_7bit(value: u8) -> u8 {
        (((value.min(63) as u16) * 127 + 31) / 63) as u8
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct LedUpdate {
    pub led: u8,
    pub rgb: Rgb6,
}

impl LedUpdate {
    pub const fn new(led: u8, rgb: Rgb6) -> Self {
        Self { led, rgb }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Protocol {
    Mk1Native,
    Mk3Native,
    FastLed,
    LaunchpadXNative,
    MiniMk3Native,
    Mk2Native,
    None,
}

impl Protocol {
    pub fn id(self) -> &'static str {
        match self {
            Self::Mk1Native => "mk1_native",
            Self::Mk3Native => "mk3_native",
            Self::FastLed => "fastled",
            Self::LaunchpadXNative => "launchpad_x_native",
            Self::MiniMk3Native => "mini_mk3_native",
            Self::Mk2Native => "mk2_native",
            Self::None => "none",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Mk1Native => "Launchpad Pro Mk1 native",
            Self::Mk3Native => "Launchpad Pro Mk3 native",
            Self::FastLed => "Apollo FastLED",
            Self::LaunchpadXNative => "Launchpad X native",
            Self::MiniMk3Native => "Launchpad Mini Mk3 native",
            Self::Mk2Native => "Launchpad Mk2 native",
            Self::None => "No output protocol",
        }
    }
}

// novation native headers ––––––––––––––––––––––––––––––––––––––––––

pub const MK1_HEADER: [u8; 7] = [0xF0, 0x00, 0x20, 0x29, 0x02, 0x10, 0x0B];
pub const MK3_HEADER: [u8; 7] = [0xF0, 0x00, 0x20, 0x29, 0x02, 0x0E, 0x03];
pub const LPX_HEADER: [u8; 7] = [0xF0, 0x00, 0x20, 0x29, 0x02, 0x0C, 0x03];
pub const MINI_HEADER: [u8; 7] = [0xF0, 0x00, 0x20, 0x29, 0x02, 0x0D, 0x03];
pub const MK2_HEADER: [u8; 7] = [0xF0, 0x00, 0x20, 0x29, 0x02, 0x18, 0x0B];
pub const MK2_MAX_ENTRIES: usize = 80;
pub const LPX_MINI_MAX_ENTRIES: usize = 81;
pub const SYSEX_END: u8 = 0xF7;

pub const MK1_LEGACY_CHUNK: usize = 24;
pub const MK1_PROTOCOL_MAX_ENTRIES: usize = 78;
pub const MK3_MAX_ENTRIES: usize = 106;

pub const MAT1JACZYYY_FASTLED_MAX_PAYLOAD: usize = 317;
pub const COREFW_FASTLED_MAX_PAYLOAD: usize = 253;

// index validity –––––––––––––––––––––––––––––––––––––––––––––––––––

pub fn filter_for_model(model: LaunchpadModel, updates: &[LedUpdate]) -> Vec<LedUpdate> {
    updates
        .iter()
        .copied()
        .filter(|u| super::model::physical_led_for_canonical(model, u.led).is_some())
        .collect()
}

// mk1 native –––––––––––––––––––––––––––––––––––––––––––––––––––––––

pub fn encode_mk1(updates: &[LedUpdate], max_entries: usize) -> Vec<Vec<u8>> {
    let max_entries = max_entries.clamp(1, MK1_PROTOCOL_MAX_ENTRIES);
    updates
        .chunks(max_entries)
        .map(|chunk| {
            let mut msg = Vec::with_capacity(MK1_HEADER.len() + chunk.len() * 4 + 1);
            msg.extend_from_slice(&MK1_HEADER);
            for u in chunk {
                msg.push(u.led);
                msg.extend_from_slice(&[u.rgb.r, u.rgb.g, u.rgb.b]);
            }
            msg.push(SYSEX_END);
            msg
        })
        .collect()
}

pub fn clear_mk1_centre() -> Vec<u8> {
    let mut msg = Vec::with_capacity(MK1_HEADER.len() + 64 * 4 + 1);
    msg.extend_from_slice(&MK1_HEADER);
    for y in 1u8..=8 {
        for x in 1u8..=8 {
            msg.extend_from_slice(&[y * 10 + x, 0, 0, 0]);
        }
    }
    msg.push(SYSEX_END);
    msg
}

pub fn clear_mk1_all() -> Vec<Vec<u8>> {
    let updates: Vec<LedUpdate> = cells(LaunchpadModel::ProMk1)
        .iter()
        .map(|c| LedUpdate::new(c.led, Rgb6::BLACK))
        .collect();
    encode_mk1(&updates, MK1_LEGACY_CHUNK)
}

// mk3 native –––––––––––––––––––––––––––––––––––––––––––––––––––––––

pub fn encode_mk3(updates: &[LedUpdate]) -> Vec<Vec<u8>> {
    updates
        .chunks(MK3_MAX_ENTRIES)
        .map(|chunk| {
            let mut msg = Vec::with_capacity(MK3_HEADER.len() + chunk.len() * 5 + 1);
            msg.extend_from_slice(&MK3_HEADER);
            for u in chunk {
                msg.push(0x03); // lighting type: RGB
                msg.push(u.led);
                msg.push(Rgb6::to_7bit(u.rgb.r));
                msg.push(Rgb6::to_7bit(u.rgb.g));
                msg.push(Rgb6::to_7bit(u.rgb.b));
            }
            msg.push(SYSEX_END);
            msg
        })
        .collect()
}

pub fn clear_mk3() -> Vec<u8> {
    let mut msg = Vec::with_capacity(MK3_HEADER.len() + 2);
    msg.extend_from_slice(&MK3_HEADER);
    msg.push(0x00);
    msg.push(SYSEX_END);
    msg
}

// x / mini mk3 native ––––––––––––––––––––––––––––––––––––––––––––––

fn encode_type3(header: [u8; 7], updates: &[LedUpdate]) -> Vec<Vec<u8>> {
    updates
        .chunks(LPX_MINI_MAX_ENTRIES)
        .map(|chunk| {
            let mut msg = Vec::with_capacity(header.len() + chunk.len() * 5 + 1);
            msg.extend_from_slice(&header);
            for u in chunk {
                msg.push(0x03); // lighting type: RGB
                msg.push(u.led);
                msg.push(Rgb6::to_7bit(u.rgb.r));
                msg.push(Rgb6::to_7bit(u.rgb.g));
                msg.push(Rgb6::to_7bit(u.rgb.b));
            }
            msg.push(SYSEX_END);
            msg
        })
        .collect()
}

pub fn encode_launchpad_x(updates: &[LedUpdate]) -> Vec<Vec<u8>> {
    encode_type3(LPX_HEADER, updates)
}

pub fn encode_mini_mk3(updates: &[LedUpdate]) -> Vec<Vec<u8>> {
    encode_type3(MINI_HEADER, updates)
}

pub fn clear_type3(model: LaunchpadModel) -> Vec<Vec<u8>> {
    let updates: Vec<LedUpdate> = super::model::cells(model)
        .iter()
        .map(|c| LedUpdate::new(c.led, Rgb6::BLACK))
        .collect();
    match model {
        LaunchpadModel::LaunchpadX => encode_launchpad_x(&updates),
        LaunchpadModel::MiniMk3 => encode_mini_mk3(&updates),
        _ => Vec::new(),
    }
}

// mk2 native –––––––––––––––––––––––––––––––––––––––––––––––––––––––

pub fn encode_mk2(updates: &[LedUpdate]) -> Vec<Vec<u8>> {
    updates
        .chunks(MK2_MAX_ENTRIES)
        .map(|chunk| {
            let mut msg = Vec::with_capacity(MK2_HEADER.len() + chunk.len() * 4 + 1);
            msg.extend_from_slice(&MK2_HEADER);
            for u in chunk {
                msg.push(u.led);
                msg.extend_from_slice(&[u.rgb.r, u.rgb.g, u.rgb.b]);
            }
            msg.push(SYSEX_END);
            msg
        })
        .collect()
}

pub fn clear_mk2() -> Vec<u8> {
    vec![0xF0, 0x00, 0x20, 0x29, 0x02, 0x18, 0x0E, 0x00, 0xF7]
}

pub fn programmer_mode_message(model: LaunchpadModel, enabled: bool) -> Option<Vec<u8>> {
    let id = match model {
        LaunchpadModel::ProMk3 => 0x0E,
        LaunchpadModel::LaunchpadX => 0x0C,
        LaunchpadModel::MiniMk3 => 0x0D,
        _ => return None,
    };
    Some(vec![
        0xF0,
        0x00,
        0x20,
        0x29,
        0x02,
        id,
        0x0E,
        u8::from(enabled),
        0xF7,
    ])
}

// FastLED ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––

pub const FASTLED_HEADER: [u8; 2] = [0xF0, 0x5F];
pub const FASTLED_COMPACT_MAX_TARGETS: usize = 7;
pub const FASTLED_COUNT_BIT: u8 = 0x40;

pub fn fastled_target(model: LaunchpadModel, led: u8) -> Option<u8> {
    match model {
        LaunchpadModel::ProMk3 => match led {
            101..=108 => Some(led - 100),
            1..=99 => Some(led),
            _ => None,
        },
        LaunchpadModel::ProMk1 => match led {
            1..=99 => Some(led),
            _ => None,
        },
        _ => None,
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct ColourBlock {
    rgb: Rgb6,
    targets: Vec<u8>,
}

fn optimize_grid_lines(targets: &[u8]) -> Vec<u8> {
    let unique: Vec<u8> = {
        let mut seen = [false; 128];
        targets
            .iter()
            .copied()
            .filter(|&t| {
                t < 128 && !seen[t as usize] && {
                    seen[t as usize] = true;
                    true
                }
            })
            .collect()
    };
    if unique.is_empty() || unique.contains(&0) {
        return unique;
    }
    let present: std::collections::HashSet<u8> = unique.iter().copied().collect();

    let rows = {
        let mut out = unique.clone();
        let mut changed = true;
        while changed {
            changed = false;
            for line in 1u8..=8 {
                let pads: Vec<u8> = (1u8..=8).map(|x| line * 10 + x).collect();
                if pads.iter().all(|p| present.contains(p)) && pads.iter().all(|p| out.contains(p))
                {
                    out.retain(|t| !pads.contains(t));
                    let macro_target = 100 + line;
                    if !out.contains(&macro_target) {
                        out.push(macro_target);
                    }
                    changed = true;
                }
            }
        }
        out
    };

    let columns = {
        let mut out = unique.clone();
        let mut changed = true;
        while changed {
            changed = false;
            for line in 1u8..=8 {
                let pads: Vec<u8> = (1u8..=8).map(|y| y * 10 + line).collect();
                if pads.iter().all(|p| present.contains(p)) && pads.iter().all(|p| out.contains(p))
                {
                    out.retain(|t| !pads.contains(t));
                    let macro_target = 110 + line;
                    if !out.contains(&macro_target) {
                        out.push(macro_target);
                    }
                    changed = true;
                }
            }
        }
        out
    };

    if columns.len() < rows.len() {
        columns
    } else {
        rows
    }
}

fn encode_fastled_block(rgb: Rgb6, targets: &[u8]) -> Vec<u8> {
    debug_assert!(!targets.is_empty() && targets.len() <= 127);
    let count = targets.len();
    if count <= FASTLED_COMPACT_MAX_TARGETS {
        let mut r = rgb.r & 0x3F;
        let mut g = rgb.g & 0x3F;
        let mut b = rgb.b & 0x3F;
        if count & 0b100 != 0 {
            r |= FASTLED_COUNT_BIT;
        }
        if count & 0b010 != 0 {
            g |= FASTLED_COUNT_BIT;
        }
        if count & 0b001 != 0 {
            b |= FASTLED_COUNT_BIT;
        }
        let mut out = Vec::with_capacity(3 + count);
        out.extend_from_slice(&[r, g, b]);
        out.extend_from_slice(targets);
        out
    } else {
        let mut out = Vec::with_capacity(4 + count);
        out.extend_from_slice(&[rgb.r & 0x3F, rgb.g & 0x3F, rgb.b & 0x3F, count as u8]);
        out.extend_from_slice(targets);
        out
    }
}

pub fn encode_fastled(
    model: LaunchpadModel,
    updates: &[LedUpdate],
    max_payload: usize,
) -> Vec<Vec<u8>> {
    if max_payload < 4 {
        return Vec::new();
    }

    let mut by_target: std::collections::BTreeMap<u8, Rgb6> = std::collections::BTreeMap::new();
    let is_mirror = |led: u8| model == LaunchpadModel::ProMk3 && (101..=108).contains(&led);
    for u in updates.iter().filter(|u| is_mirror(u.led)) {
        if let Some(target) = fastled_target(model, u.led) {
            by_target.insert(target, u.rgb);
        }
    }
    for u in updates.iter().filter(|u| !is_mirror(u.led)) {
        if let Some(target) = fastled_target(model, u.led) {
            by_target.insert(target, u.rgb);
        }
    }
    if by_target.is_empty() {
        return Vec::new();
    }

    let mut groups: Vec<ColourBlock> = Vec::new();
    for (target, rgb) in by_target {
        match groups.iter_mut().find(|b| b.rgb == rgb) {
            Some(block) => block.targets.push(target),
            None => groups.push(ColourBlock {
                rgb,
                targets: vec![target],
            }),
        }
    }

    let max_targets = (max_payload.saturating_sub(4)).clamp(1, 127);
    let mut blocks: Vec<Vec<u8>> = Vec::new();
    for group in groups {
        let optimized = optimize_grid_lines(&group.targets);
        for chunk in optimized.chunks(max_targets) {
            blocks.push(encode_fastled_block(group.rgb, chunk));
        }
    }

    let mut messages = Vec::new();
    let mut payload: Vec<u8> = Vec::new();
    for block in blocks {
        if !payload.is_empty() && payload.len() + block.len() > max_payload {
            messages.push(fastled_message(&payload));
            payload.clear();
        }
        payload.extend_from_slice(&block);
    }
    if !payload.is_empty() {
        messages.push(fastled_message(&payload));
    }
    messages
}

fn fastled_message(payload: &[u8]) -> Vec<u8> {
    let mut msg = Vec::with_capacity(2 + payload.len() + 1);
    msg.extend_from_slice(&FASTLED_HEADER);
    msg.extend_from_slice(payload);
    msg.push(SYSEX_END);
    msg
}

pub fn clear_fastled() -> Vec<u8> {
    fastled_message(&[0x00, 0x00, FASTLED_COUNT_BIT, 0x00])
}

pub fn test_pattern_messages(model: LaunchpadModel, protocol: Protocol) -> Vec<Vec<u8>> {
    let updates: Vec<LedUpdate> = cells(model)
        .iter()
        .filter(|c| c.zone != super::model::PadZone::Main || (c.x + c.y) % 2 == 0)
        .map(|c| LedUpdate::new(c.led, Rgb6::new(63, 32, 0)))
        .collect();
    match protocol {
        Protocol::Mk1Native => encode_mk1(&updates, MK1_PROTOCOL_MAX_ENTRIES),
        Protocol::Mk3Native => encode_mk3(&updates),
        Protocol::FastLed => encode_fastled(model, &updates, COREFW_FASTLED_MAX_PAYLOAD),
        Protocol::LaunchpadXNative => encode_launchpad_x(&updates),
        Protocol::MiniMk3Native => encode_mini_mk3(&updates),
        Protocol::Mk2Native => encode_mk2(&updates),
        Protocol::None => Vec::new(),
    }
}
