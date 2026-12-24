// src-tauri/src/launchpad/model.rs
//! Launchpad hardware models, LED layouts, and model-level capabilities

use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

pub const NOVATION_MANUFACTURER: [u8; 3] = [0x00, 0x20, 0x29];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LaunchpadModel {
    ProMk1,
    ProMk3,
    LaunchpadX,
    MiniMk3,
    Mk2,
    Unknown,
}

impl LaunchpadModel {
    pub fn id(self) -> &'static str {
        match self {
            Self::ProMk1 => "pro_mk1",
            Self::ProMk3 => "pro_mk3",
            Self::LaunchpadX => "launchpad_x",
            Self::MiniMk3 => "mini_mk3",
            Self::Mk2 => "mk2",
            Self::Unknown => "unknown",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::ProMk1 => "Launchpad Pro (Mk1)",
            Self::ProMk3 => "Launchpad Pro Mk3",
            Self::LaunchpadX => "Launchpad X",
            Self::MiniMk3 => "Launchpad Mini Mk3",
            Self::Mk2 => "Launchpad Mk2",
            Self::Unknown => "Unknown Launchpad",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        Some(match id {
            "pro_mk1" => Self::ProMk1,
            "pro_mk3" => Self::ProMk3,
            "launchpad_x" => Self::LaunchpadX,
            "mini_mk3" => Self::MiniMk3,
            "mk2" => Self::Mk2,
            "unknown" => Self::Unknown,
            _ => return None,
        })
    }

    pub fn output_supported(self) -> bool {
        matches!(
            self,
            Self::ProMk1 | Self::ProMk3 | Self::LaunchpadX | Self::MiniMk3 | Self::Mk2
        )
    }

    pub fn product_id(self) -> Option<u8> {
        match self {
            Self::ProMk1 => Some(0x10),
            Self::ProMk3 => Some(0x0E),
            Self::LaunchpadX => Some(0x0C),
            Self::MiniMk3 => Some(0x0D),
            Self::Mk2 => Some(0x18),
            Self::Unknown => None,
        }
    }

    pub fn selectable() -> &'static [LaunchpadModel] {
        &[
            LaunchpadModel::ProMk1,
            LaunchpadModel::ProMk3,
            LaunchpadModel::LaunchpadX,
            LaunchpadModel::MiniMk3,
            LaunchpadModel::Mk2,
        ]
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PadZone {
    Main,
    Top,
    Right,
    Left,
    Bottom,
    Logo,
    Setup,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PadCell {
    pub x: i16,
    pub y: i16,
    pub led: u8,
    pub zone: PadZone,
}

impl PadCell {
    pub const fn new(x: i16, y: i16, led: u8, zone: PadZone) -> Self {
        Self { x, y, led, zone }
    }
}

pub fn led_for_cell(model: LaunchpadModel, x: i16, y: i16) -> Option<u8> {
    let ring = match (x, y) {
        (1..=8, 1..=8) => Some((y * 10 + x) as u8),
        (1..=8, 9) => Some((90 + x) as u8),
        (0, 1..=8) => Some((y * 10) as u8),
        (9, 1..=8) => Some((y * 10 + 9) as u8),
        (1..=8, 0) => Some(x as u8),
        (0, 9) => Some(90),
        (9, 9) => Some(99),
        _ => None,
    };
    let present = match model {
        LaunchpadModel::ProMk1 | LaunchpadModel::ProMk3 => ring,
        LaunchpadModel::LaunchpadX | LaunchpadModel::MiniMk3 => match (x, y) {
            (1..=8, 1..=8) | (1..=8, 9) | (9, 1..=8) | (9, 9) => ring,
            _ => None,
        },
        LaunchpadModel::Mk2 => match (x, y) {
            (1..=8, 1..=8) | (9, 1..=8) => ring,
            (1..=8, 9) => Some((103 + x) as u8),
            _ => None,
        },
        LaunchpadModel::Unknown => None,
    };
    present.or_else(|| match (model, x, y) {
        (LaunchpadModel::ProMk3, 1..=8, -1) => Some((100 + x) as u8),
        _ => None,
    })
}

pub fn cell_for_canonical_led(led: u8) -> Option<(i16, i16)> {
    let x = i16::from(led % 10);
    let y = i16::from(led / 10);
    match led {
        1..=8 => Some((x, 0)),
        91..=98 => Some((x, 9)),
        101..=108 => Some((i16::from(led - 100), -1)),
        90 => Some((0, 9)),
        99 => Some((9, 9)),
        _ if (1..=8).contains(&x) && (1..=8).contains(&y) => Some((x, y)),
        _ if x == 0 && (1..=8).contains(&y) => Some((x, y)),
        _ if x == 9 && (1..=8).contains(&y) => Some((x, y)),
        _ => None,
    }
}

pub fn physical_led_for_canonical(model: LaunchpadModel, canonical: u8) -> Option<u8> {
    let (x, y) = cell_for_canonical_led(canonical)?;
    led_for_cell(model, x, y)
}

pub fn zone_for_cell(x: i16, y: i16) -> PadZone {
    match (x, y) {
        (1..=8, 1..=8) => PadZone::Main,
        (1..=8, 9) => PadZone::Top,
        (9, 1..=8) => PadZone::Right,
        (0, 1..=8) => PadZone::Left,
        (1..=8, 0) => PadZone::Bottom,
        (1..=8, -1) => PadZone::Bottom,
        (9, 9) => PadZone::Logo,
        (0, 9) => PadZone::Setup,
        _ => PadZone::Main,
    }
}

fn build_cells(model: LaunchpadModel) -> Vec<PadCell> {
    let mut cells = Vec::new();
    for y in -1..=9i16 {
        for x in 0..=9i16 {
            if let Some(led) = led_for_cell(model, x, y) {
                cells.push(PadCell::new(x, y, led, zone_for_cell(x, y)));
            }
        }
    }
    cells
}

fn cells_static(model: LaunchpadModel) -> &'static [PadCell] {
    static MK1: OnceLock<Vec<PadCell>> = OnceLock::new();
    static MK3: OnceLock<Vec<PadCell>> = OnceLock::new();
    static LPX: OnceLock<Vec<PadCell>> = OnceLock::new();
    static MINI: OnceLock<Vec<PadCell>> = OnceLock::new();
    static MK2: OnceLock<Vec<PadCell>> = OnceLock::new();
    match model {
        LaunchpadModel::ProMk1 => MK1.get_or_init(|| build_cells(LaunchpadModel::ProMk1)),
        LaunchpadModel::ProMk3 => MK3.get_or_init(|| build_cells(LaunchpadModel::ProMk3)),
        LaunchpadModel::LaunchpadX => LPX.get_or_init(|| build_cells(LaunchpadModel::LaunchpadX)),
        LaunchpadModel::MiniMk3 => MINI.get_or_init(|| build_cells(LaunchpadModel::MiniMk3)),
        LaunchpadModel::Mk2 => MK2.get_or_init(|| build_cells(LaunchpadModel::Mk2)),
        LaunchpadModel::Unknown => &[],
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct ModelCapabilities {
    pub model: String,
    pub model_label: String,
    pub output_supported: bool,
    pub rgb: bool,
    pub led_count: usize,
    pub grid_width: u8,
    pub grid_height: u8,
    pub rgb_depth: u8,
    pub native_max_entries: usize,
    pub sysex_header: Vec<u8>,
    pub product_id: Option<u8>,
}

pub fn model_capabilities(model: LaunchpadModel) -> ModelCapabilities {
    let (rgb_depth, max_entries) = match model {
        LaunchpadModel::ProMk1 => (6, 24),
        LaunchpadModel::ProMk3 => (7, 106),
        LaunchpadModel::LaunchpadX | LaunchpadModel::MiniMk3 => (7, 81),
        LaunchpadModel::Mk2 => (6, 80),
        LaunchpadModel::Unknown => (0, 0),
    };
    ModelCapabilities {
        model: model.id().into(),
        model_label: model.label().into(),
        output_supported: model.output_supported(),
        rgb: model.output_supported(),
        led_count: cells_static(model).len(),
        grid_width: 8,
        grid_height: 8,
        rgb_depth,
        native_max_entries: max_entries,
        sysex_header: sysex_header(model),
        product_id: model.product_id(),
    }
}

pub fn sysex_header(model: LaunchpadModel) -> Vec<u8> {
    match model.product_id() {
        Some(id) => vec![0xF0, 0x00, 0x20, 0x29, 0x02, id],
        None => Vec::new(),
    }
}

pub fn cells(model: LaunchpadModel) -> &'static [PadCell] {
    cells_static(model)
}

pub fn guess_model_from_port_name(name: &str) -> Option<LaunchpadModel> {
    let n = name.to_ascii_lowercase();
    if n.contains("lppromk3") || n.contains("launchpad pro mk3") || n.contains("launchpad pro mk 3")
    {
        Some(LaunchpadModel::ProMk3)
    } else if n.contains("launchpad x") || n.contains("lpx") {
        Some(LaunchpadModel::LaunchpadX)
    } else if n.contains("launchpad mini mk3") || n.contains("lpminimk3") {
        Some(LaunchpadModel::MiniMk3)
    } else if n.contains("launchpad mk2") || n.contains("launchpad mk 2") {
        Some(LaunchpadModel::Mk2)
    } else if n.contains("launchpad pro") || n.contains("launchpad open") {
        Some(LaunchpadModel::ProMk1)
    } else {
        None
    }
}

pub fn is_launchpad_port_name(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.contains("launchpad")
        || n.contains("lppro")
        || n.contains("lp pro")
        || n.contains("live port")
}
