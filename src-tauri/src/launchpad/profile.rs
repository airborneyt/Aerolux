// src-tauri/src/launchpad/profile.rs
//! resolved device profile: model + firmware + capability

use serde_json::{json, Value};

use super::firmware::{Firmware, FirmwareCapabilities};
use super::inquiry::{Confidence, Identification, IdentityReply};
use super::model::{
    cells, guess_model_from_port_name, is_launchpad_port_name, model_capabilities,
    physical_led_for_canonical, LaunchpadModel,
};
use super::protocol::{
    clear_fastled, clear_mk1_all, clear_mk1_centre, clear_mk2, clear_mk3, clear_type3,
    encode_fastled, encode_launchpad_x, encode_mini_mk3, encode_mk1, encode_mk2, encode_mk3,
    filter_for_model, test_pattern_messages, LedUpdate, Protocol, COREFW_FASTLED_MAX_PAYLOAD,
    LPX_MINI_MAX_ENTRIES, MAT1JACZYYY_FASTLED_MAX_PAYLOAD, MK1_LEGACY_CHUNK,
    MK1_PROTOCOL_MAX_ENTRIES, MK2_MAX_ENTRIES, MK3_MAX_ENTRIES,
};

#[derive(Clone, Debug)]
pub struct DeviceProfile {
    pub model: LaunchpadModel,
    pub firmware: Firmware,
    pub protocol: Protocol,
    pub confidence: Confidence,
    pub identity: Option<IdentityReply>,
    pub capabilities: FirmwareCapabilities,
    pub corefw_flags: Option<u16>,
    pub endpoint: Option<String>,
    pub manual_model: bool,
    pub manual_firmware: bool,
    pub warnings: Vec<String>,
}

impl DeviceProfile {
    pub fn from_identification(
        identification: Identification,
        manual_model: Option<LaunchpadModel>,
        manual_firmware: Option<Firmware>,
        endpoint: Option<String>,
    ) -> Self {
        let mut warnings = identification.warnings.clone();

        let model = manual_model.unwrap_or(identification.model);
        let manual_model = manual_model.is_some() && manual_model != Some(identification.model);
        if manual_model {
            warnings.push(format!(
                "Model manually overridden to {} (inquiry reported {}).",
                model.label(),
                identification.model.label()
            ));
        }

        let firmware = manual_firmware.unwrap_or(identification.firmware);
        let manual_firmware =
            manual_firmware.is_some() && manual_firmware != Some(identification.firmware);
        if manual_firmware {
            warnings.push(format!(
                "Firmware manually overridden to {} (inquiry reported {}).",
                firmware.label(),
                identification.firmware.label()
            ));
        }

        let capabilities = identification
            .corefw_capabilities
            .unwrap_or_else(|| FirmwareCapabilities::for_firmware(firmware));
        let protocol = select_protocol(model, firmware, capabilities);

        if model != LaunchpadModel::Unknown && !model.output_supported() {
            warnings.push(format!(
                "{} is recognised, but Aerolux cannot drive its LEDs yet.",
                model.label()
            ));
        }

        warnings.extend(protocol_mode_warnings(protocol));

        if let Some(endpoint) = endpoint.as_deref() {
            if endpoint_kind(endpoint) == "daw" {
                warnings.push(
                    "This is the DAW/Session port. LED SysEx normally belongs on the MIDI or \
                     standalone port."
                        .to_string(),
                );
            }
        }

        Self {
            model,
            firmware,
            protocol,
            confidence: if manual_model || manual_firmware {
                Confidence::Inferred
            } else {
                identification.confidence
            },
            identity: identification.identity,
            capabilities,
            corefw_flags: identification.corefw_flags,
            endpoint,
            manual_model,
            manual_firmware,
            warnings,
        }
    }

    pub fn with_manual_overrides(
        mut self,
        manual_model: Option<LaunchpadModel>,
        manual_firmware: Option<Firmware>,
    ) -> Self {
        let previous_model = self.model;
        let previous_firmware = self.firmware;
        self.model = manual_model.unwrap_or(self.model);
        self.firmware = manual_firmware.unwrap_or(self.firmware);
        self.manual_model = manual_model.is_some() && manual_model != Some(previous_model);
        self.manual_firmware =
            manual_firmware.is_some() && manual_firmware != Some(previous_firmware);

        if !self.manual_model && !self.manual_firmware {
            return self;
        }

        self.warnings.retain(|warning| {
            !warning.contains("Programmer Mode")
                && !warning.contains("FastLED is only accepted")
                && !warning.contains("cannot drive its LEDs yet")
        });
        if self.manual_model {
            self.warnings.push(format!(
                "Model manually overridden to {} (inquiry reported {}).",
                self.model.label(),
                previous_model.label()
            ));
        }
        if self.manual_firmware {
            self.warnings.push(format!(
                "Firmware manually overridden to {} (inquiry reported {}).",
                self.firmware.label(),
                previous_firmware.label()
            ));
        }
        self.protocol = select_protocol(self.model, self.firmware, self.capabilities);
        if !self.model.output_supported() {
            self.warnings.push(format!(
                "{} is recognised, but Aerolux cannot drive its LEDs yet.",
                self.model.label()
            ));
        }
        self.warnings.extend(protocol_mode_warnings(self.protocol));
        self.confidence = Confidence::Inferred;
        self
    }

    pub fn from_manual(
        model: LaunchpadModel,
        firmware: Firmware,
        endpoint: Option<String>,
        warning: impl Into<String>,
    ) -> Self {
        let mut warnings = vec![warning.into()];
        let capabilities = FirmwareCapabilities::for_firmware(firmware);
        let protocol = select_protocol(model, firmware, capabilities);
        if !model.output_supported() {
            warnings.push(format!(
                "{} is not an output-supported model.",
                model.label()
            ));
        }
        warnings.extend(protocol_mode_warnings(protocol));
        Self {
            model,
            firmware,
            protocol,
            confidence: if model == LaunchpadModel::Unknown {
                Confidence::Unknown
            } else {
                Confidence::Inferred
            },
            identity: None,
            capabilities,
            corefw_flags: None,
            endpoint,
            manual_model: false,
            manual_firmware: false,
            warnings,
        }
    }

    pub fn output_supported(&self) -> bool {
        self.protocol != Protocol::None
    }

    pub fn encode(&self, updates: &[LedUpdate]) -> Vec<Vec<u8>> {
        let updates = filter_for_model(self.model, updates);
        let updates = merge_bottom_rows(self.model, self.protocol, &updates);
        let updates = translate_to_physical(self.model, &updates);
        match self.protocol {
            Protocol::Mk1Native => encode_mk1(&updates, MK1_LEGACY_CHUNK),
            Protocol::Mk3Native => encode_mk3(&updates),
            Protocol::FastLed => encode_fastled(
                self.model,
                &updates,
                if self.firmware == Firmware::PerformanceCfw {
                    MAT1JACZYYY_FASTLED_MAX_PAYLOAD
                } else {
                    COREFW_FASTLED_MAX_PAYLOAD
                },
            ),
            Protocol::LaunchpadXNative => encode_launchpad_x(&updates),
            Protocol::MiniMk3Native => encode_mini_mk3(&updates),
            Protocol::Mk2Native => encode_mk2(&updates),
            Protocol::None => Vec::new(),
        }
    }

    pub fn clear_basic(&self) -> Vec<Vec<u8>> {
        match self.protocol {
            Protocol::Mk1Native => vec![clear_mk1_centre()],
            Protocol::Mk3Native => vec![clear_mk3()],
            Protocol::FastLed => vec![clear_fastled()],
            Protocol::Mk2Native => vec![clear_mk2()],
            Protocol::LaunchpadXNative | Protocol::MiniMk3Native => clear_type3(self.model),
            Protocol::None => Vec::new(),
        }
    }

    pub fn clear_all(&self) -> Vec<Vec<u8>> {
        match self.protocol {
            Protocol::Mk1Native => clear_mk1_all(),
            Protocol::Mk3Native => vec![clear_mk3()],
            Protocol::FastLed => vec![clear_fastled()],
            Protocol::Mk2Native => vec![clear_mk2()],
            Protocol::LaunchpadXNative | Protocol::MiniMk3Native => clear_type3(self.model),
            Protocol::None => Vec::new(),
        }
    }

    pub fn test_messages(&self) -> Vec<Vec<u8>> {
        if !self.output_supported() {
            return Vec::new();
        }
        test_pattern_messages(self.model, self.protocol)
    }

    pub fn to_json(&self) -> Value {
        let model = model_capabilities(self.model);
        let led_count = cells(self.model).len();
        json!({
            "model": self.model.id(),
            "model_label": self.model.label(),
            "firmware": self.firmware.id(),
            "firmware_label": self.firmware.label(),
            "protocol": self.protocol.id(),
            "protocol_label": self.protocol.label(),
            "output_supported": self.output_supported(),
            "confidence": match self.confidence {
                Confidence::Confirmed => "confirmed",
                Confidence::Inferred => "inferred",
                Confidence::Unknown => "unknown",
            },
            "manual_model": self.manual_model,
            "manual_firmware": self.manual_firmware,
            "endpoint": self.endpoint,
            "endpoint_kind": self.endpoint.as_deref().map(endpoint_kind).unwrap_or("unknown"),
            "identity": self.identity.as_ref().map(|i| json!({
                "device_id": i.device_id,
                "family": format!("0x{:04X}", i.family),
                "member": format!("0x{:04X}", i.member),
                "version": i.version_string(),
                "version_hex": i.version_hex(),
            })),
            "corefw_flags": self.corefw_flags,
            "capabilities": {
                "rgb": self.output_supported(),
                "rgb_depth": match self.protocol {
                    Protocol::Mk3Native | Protocol::LaunchpadXNative | Protocol::MiniMk3Native => 7,
                    Protocol::Mk1Native | Protocol::FastLed | Protocol::Mk2Native => 6,
                    Protocol::None => 0,
                },
                "led_count": led_count,
                "grid_width": model.grid_width,
                "grid_height": model.grid_height,
                "merged_bottom_row": self.model == LaunchpadModel::ProMk3,
                "protocol_max_entries": match self.protocol {
                    Protocol::Mk1Native => MK1_PROTOCOL_MAX_ENTRIES,
                    Protocol::Mk3Native => MK3_MAX_ENTRIES,
                    Protocol::LaunchpadXNative | Protocol::MiniMk3Native => LPX_MINI_MAX_ENTRIES,
                    Protocol::Mk2Native => MK2_MAX_ENTRIES,
                    Protocol::FastLed => 127,
                    Protocol::None => 0,
                },
                "chunk_size": match self.protocol {
                    Protocol::Mk1Native => MK1_LEGACY_CHUNK,
                    Protocol::Mk3Native => MK3_MAX_ENTRIES,
                    Protocol::LaunchpadXNative | Protocol::MiniMk3Native => LPX_MINI_MAX_ENTRIES,
                    Protocol::Mk2Native => MK2_MAX_ENTRIES,
                    Protocol::FastLed => 253,
                    Protocol::None => 0,
                },
                "fastled": self.capabilities.fastled && self.protocol == Protocol::FastLed,
                "palette": self.capabilities.palette,
                "m0_status": self.capabilities.m0_status,
                "m0_stats": self.capabilities.m0_stats,
            },
            "programmer_mode_required": self.protocol == Protocol::Mk3Native,
            "programmer_mode_available": matches!(
                self.protocol,
                Protocol::Mk3Native | Protocol::LaunchpadXNative | Protocol::MiniMk3Native
            ),
            "warnings": self.warnings,
        })
    }
}

pub fn translate_to_physical(model: LaunchpadModel, updates: &[LedUpdate]) -> Vec<LedUpdate> {
    updates
        .iter()
        .filter_map(|u| {
            physical_led_for_canonical(model, u.led).map(|led| LedUpdate::new(led, u.rgb))
        })
        .collect()
}

// merge the pro mk3 bottom rows
pub fn merge_bottom_rows(
    model: LaunchpadModel,
    protocol: Protocol,
    updates: &[LedUpdate],
) -> Vec<LedUpdate> {
    if model != LaunchpadModel::ProMk3 {
        return updates.to_vec();
    }

    let mut merged: Vec<LedUpdate> = updates
        .iter()
        .copied()
        .filter(|u| !(101..=108).contains(&u.led))
        .collect();

    for x in 1..=8u8 {
        if merged.iter().any(|u| u.led == x) {
            continue;
        }
        if let Some(mirror) = updates.iter().find(|u| u.led == 100 + x) {
            merged.push(LedUpdate::new(x, mirror.rgb));
        }
    }

    if protocol == Protocol::Mk3Native {
        let bottoms: Vec<LedUpdate> = merged
            .iter()
            .copied()
            .filter(|u| (1..=8).contains(&u.led))
            .collect();
        for u in bottoms {
            merged.push(LedUpdate::new(u.led + 100, u.rgb));
        }
    }

    merged
}

fn protocol_mode_warnings(protocol: Protocol) -> Vec<String> {
    match protocol {
        Protocol::Mk3Native => vec![
            "Launchpad Pro Mk3 uses its native SysEx lighting protocol. For full-surface \
             control put the unit in Programmer Mode (hold Setup, press the orange pad)."
                .to_string(),
        ],
        Protocol::FastLed => vec![
            "FastLED is only accepted while the firmware's custom SysEx handler is active \
             (Programmer or Performance mode)."
                .to_string(),
        ],
        Protocol::LaunchpadXNative | Protocol::MiniMk3Native => vec![
            "This model's LED SysEx is accepted in Programmer Mode or a Lighting Custom Mode."
                .to_string(),
        ],
        _ => Vec::new(),
    }
}

pub fn select_protocol(
    model: LaunchpadModel,
    firmware: Firmware,
    capabilities: FirmwareCapabilities,
) -> Protocol {
    match model {
        LaunchpadModel::ProMk1 => match firmware {
            Firmware::PerformanceCfw => Protocol::FastLed,
            Firmware::CoreFw if capabilities.fastled => Protocol::FastLed,
            _ => Protocol::Mk1Native,
        },
        LaunchpadModel::ProMk3 => match firmware {
            Firmware::CoreFw if capabilities.fastled => Protocol::FastLed,
            _ => Protocol::Mk3Native,
        },
        LaunchpadModel::LaunchpadX => Protocol::LaunchpadXNative,
        LaunchpadModel::MiniMk3 => Protocol::MiniMk3Native,
        LaunchpadModel::Mk2 => Protocol::Mk2Native,
        LaunchpadModel::Unknown => Protocol::None,
    }
}

pub fn endpoint_kind(name: &str) -> &'static str {
    let n = name.to_ascii_lowercase();
    if n.contains("daw") {
        "daw"
    } else if n.contains("din") {
        "din"
    } else if n.contains("midi") || n.contains("standalone") {
        "midi"
    } else if n.contains("launchpad") || n.contains("lppro") {
        "standalone"
    } else {
        "unknown"
    }
}

pub fn diagnostics_json(profiles: &[DeviceProfile], active: Option<&DeviceProfile>) -> Value {
    let outputs: Vec<Value> = profiles.iter().map(DeviceProfile::to_json).collect();
    let models: Vec<Value> = LaunchpadModel::selectable()
        .iter()
        .map(|m| {
            json!({
                "id": m.id(),
                "label": m.label(),
                "output_supported": m.output_supported(),
            })
        })
        .collect();
    let firmware_options: Vec<Value> =
        [Firmware::Stock, Firmware::PerformanceCfw, Firmware::CoreFw]
            .iter()
            .map(|f| json!({ "id": f.id(), "label": f.label() }))
            .collect();
    json!({
        "devices": outputs,
        "active": active.map(DeviceProfile::to_json),
        "models": models,
        "firmware_options": firmware_options,
    })
}

pub fn port_is_launchpad(name: &str) -> bool {
    is_launchpad_port_name(name) || guess_model_from_port_name(name).is_some()
}
