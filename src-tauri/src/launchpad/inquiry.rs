// src-tauri/src/launchpad/inquiry.rs
//! device identification

use serde::Serialize;

use super::firmware::{firmware_from_inquiry, Firmware, FirmwareCapabilities, CAP_FASTLED};
use super::model::{guess_model_from_port_name, LaunchpadModel, NOVATION_MANUFACTURER};

pub const UNIVERSAL_DEVICE_INQUIRY: [u8; 6] = [0xF0, 0x7E, 0x7F, 0x06, 0x01, 0xF7];
pub const COREFW_CAPABILITY_QUERY: [u8; 9] = [0xF0, 0x00, 0x20, 0x29, 0x02, 0x7F, 0x02, 0x01, 0xF7];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Confidence {
    Confirmed,
    Inferred,
    Unknown,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct IdentityReply {
    pub device_id: u8,
    pub manufacturer: [u8; 3],
    pub family: u16,
    pub member: u16,
    pub version: [u8; 4],
}

impl IdentityReply {
    pub fn version_string(&self) -> String {
        self.version
            .iter()
            .map(u8::to_string)
            .collect::<Vec<_>>()
            .join(".")
    }

    pub fn version_hex(&self) -> String {
        self.version
            .iter()
            .map(|b| format!("{b:02X}"))
            .collect::<Vec<_>>()
            .join(" ")
    }
}

impl std::fmt::Display for Confidence {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Confirmed => f.write_str("confirmed"),
            Self::Inferred => f.write_str("inferred"),
            Self::Unknown => f.write_str("unknown"),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct ModelIdentification {
    pub model: LaunchpadModel,
    pub confidence: Confidence,
    pub warnings: Vec<String>,
}

pub fn parse_identity_reply(data: &[u8]) -> Option<IdentityReply> {
    let start = data.iter().position(|&b| b == 0xF0)?;
    let end = data[start + 1..].iter().position(|&b| b == 0xF7)? + start + 1;
    let msg = &data[start..=end];
    if msg.len() < 17 {
        return None;
    }
    if msg[1] != 0x7E || msg[3] != 0x06 || msg[4] != 0x02 {
        return None;
    }
    let manufacturer = [msg[5], msg[6], msg[7]];
    if manufacturer != NOVATION_MANUFACTURER {
        return None;
    }
    if msg.len() < 17 {
        return None;
    }
    let family = u16::from_le_bytes([msg[8], msg[9]]);
    let member = u16::from_le_bytes([msg[10], msg[11]]);
    let mut version = [0u8; 4];
    version.copy_from_slice(&msg[12..16]);
    Some(IdentityReply {
        device_id: msg[2],
        manufacturer,
        family,
        member,
        version,
    })
}

pub fn identify_model(reply: &IdentityReply, port_hint: Option<&str>) -> ModelIdentification {
    let hint = port_hint.and_then(guess_model_from_port_name);
    let mut warnings = Vec::new();

    let (model, confidence) = match reply.family {
        0x0051 => (LaunchpadModel::ProMk1, Confidence::Confirmed),
        0x0123 => (LaunchpadModel::ProMk3, Confidence::Confirmed),
        0x0103 => (LaunchpadModel::LaunchpadX, Confidence::Confirmed),
        0x0069 => (LaunchpadModel::Mk2, Confidence::Confirmed),
        0x0113 => {
            if hint == Some(LaunchpadModel::ProMk3) {
                warnings.push(
                    "Identity family 0x0113 normally belongs to the Launchpad Mini Mk3, but \
                     this port looks like a Launchpad Pro Mk3. If it is a Pro Mk3, select the \
                     model manually."
                        .to_string(),
                );
                (LaunchpadModel::MiniMk3, Confidence::Inferred)
            } else {
                (LaunchpadModel::MiniMk3, Confidence::Confirmed)
            }
        }
        other => {
            warnings.push(format!(
                "Unrecognised Novation device family 0x{other:04X}."
            ));
            (LaunchpadModel::Unknown, Confidence::Unknown)
        }
    };

    ModelIdentification {
        model,
        confidence,
        warnings,
    }
}

#[derive(Clone, Debug)]
pub struct Identification {
    pub identity: Option<IdentityReply>,
    pub model: LaunchpadModel,
    pub firmware: Firmware,
    pub confidence: Confidence,
    pub warnings: Vec<String>,
    pub corefw_capabilities: Option<FirmwareCapabilities>,
    pub corefw_flags: Option<u16>,
}

impl Identification {
    pub fn from_identity(reply: IdentityReply, port_hint: Option<&str>) -> Self {
        let ModelIdentification {
            model,
            confidence,
            mut warnings,
        } = identify_model(&reply, port_hint);
        let firmware = firmware_from_inquiry(model, reply.version);
        if firmware == Firmware::Unknown {
            warnings.push("The device's firmware could not be identified.".to_string());
        }
        Self {
            identity: Some(reply),
            model,
            firmware,
            confidence,
            warnings,
            corefw_capabilities: None,
            corefw_flags: None,
        }
    }

    pub fn apply_capabilities(&mut self, caps: CapabilityReply) {
        self.firmware = Firmware::CoreFw;
        self.corefw_flags = Some(caps.flags);
        self.corefw_capabilities = Some(FirmwareCapabilities::from_corefw_flags(caps.flags));
        if caps.flags & CAP_FASTLED == 0 {
            self.warnings.push(
                "CoreFW did not advertise FastLED support; native lighting will be used.".into(),
            );
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct CapabilityReply {
    pub schema: u8,
    pub device_id: u8,
    pub version: [u8; 3],
    pub flags: u16,
}

pub fn parse_capability_reply(data: &[u8]) -> Option<CapabilityReply> {
    let start = data.iter().position(|&b| b == 0xF0)?;
    let end = data[start + 1..].iter().position(|&b| b == 0xF7)? + start + 1;
    let msg = &data[start..=end];
    if msg.len() != 15 {
        return None;
    }
    if msg[1..7] != [0x00, 0x20, 0x29, 0x02, 0x7F, 0x03] {
        return None;
    }
    if msg[7] != 0x01 {
        return None;
    }
    let flags = u16::from_le_bytes([msg[12], msg[13]]);
    Some(CapabilityReply {
        schema: msg[7],
        device_id: msg[8],
        version: [msg[9], msg[10], msg[11]],
        flags,
    })
}
