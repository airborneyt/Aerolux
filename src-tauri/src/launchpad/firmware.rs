// src-tauri/src/launchpad/firmware.rs
//! firmware identities and firmware capabilities

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Firmware {
    #[default]
    Stock,
    PerformanceCfw,
    CoreFw,
    Unknown,
}

impl Firmware {
    pub fn id(self) -> &'static str {
        match self {
            Self::Stock => "stock",
            Self::PerformanceCfw => "performance_cfw",
            Self::CoreFw => "corefw",
            Self::Unknown => "unknown",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Stock => "Stock Novation firmware",
            Self::PerformanceCfw => "Mat1jaczyyy performance CFW",
            Self::CoreFw => "CoreFW",
            Self::Unknown => "Unknown firmware",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        Some(match id {
            "stock" => Self::Stock,
            "performance_cfw" => Self::PerformanceCfw,
            "corefw" | "core_fw" => Self::CoreFw,
            "unknown" => Self::Unknown,
            _ => return None,
        })
    }
}

pub const CAP_PALETTE: u16 = 1 << 0;
pub const CAP_FASTLED: u16 = 1 << 1;
pub const CAP_M0_STATUS: u16 = 1 << 2;
pub const CAP_M0_STATS: u16 = 1 << 4;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct FirmwareCapabilities {
    pub fastled: bool,
    pub palette: bool,
    pub m0_status: bool,
    pub m0_stats: bool,
}

impl FirmwareCapabilities {
    pub fn from_corefw_flags(flags: u16) -> Self {
        Self {
            fastled: flags & CAP_FASTLED != 0,
            palette: flags & CAP_PALETTE != 0,
            m0_status: flags & CAP_M0_STATUS != 0,
            m0_stats: flags & CAP_M0_STATS != 0,
        }
    }

    pub fn for_firmware(firmware: Firmware) -> Self {
        match firmware {
            Firmware::PerformanceCfw => Self {
                fastled: true,
                palette: true,
                ..Self::default()
            },
            Firmware::CoreFw | Firmware::Stock | Firmware::Unknown => Self::default(),
        }
    }
}

pub const COREFW_INQUIRY_MARKER: [u8; 4] = [0x00, 0x09, 0x09, 0x09];

pub const PERFORMANCE_CFW_PRO_INQUIRY_MARKER: [u8; 4] = [0x00, 0x63, 0x66, 0x79];

pub fn firmware_from_inquiry(
    model: crate::launchpad::model::LaunchpadModel,
    version: [u8; 4],
) -> Firmware {
    if version == COREFW_INQUIRY_MARKER {
        return Firmware::CoreFw;
    }
    if model == crate::launchpad::model::LaunchpadModel::ProMk1
        && version == PERFORMANCE_CFW_PRO_INQUIRY_MARKER
    {
        return Firmware::PerformanceCfw;
    }
    Firmware::Stock
}
