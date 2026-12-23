//! src-tauri/src/ambience/arbiter.rs
//! per-device ownership

use std::collections::HashMap;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Lease {
    pub device: String,
    pub owner: String,
    pub generation: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ClaimOutcome {
    Granted(Lease),
    /// the same owner already holds the device; returns its existing lease
    AlreadyOwned(Lease),
    /// another runtime owns the device
    Conflict {
        current: String,
    },
    UnknownDevice,
}

#[derive(Debug, Default)]
struct Slot {
    owner: Option<String>,
    generation: u64,
}

#[derive(Debug, Default)]
pub struct Arbiter {
    devices: HashMap<String, Slot>,
}

fn lease(device: &str, owner: &str, generation: u64) -> Lease {
    Lease {
        device: device.to_string(),
        owner: owner.to_string(),
        generation,
    }
}

impl Arbiter {
    /// registers a device as unowned
    pub fn register_device(&mut self, device: &str) {
        self.devices.entry(device.to_string()).or_default();
    }

    /// forgets a device
    pub fn remove_device(&mut self, device: &str) -> Option<String> {
        self.devices.remove(device).and_then(|s| s.owner)
    }

    pub fn owner_of(&self, device: &str) -> Option<&str> {
        self.devices.get(device)?.owner.as_deref()
    }

    pub fn generation_of(&self, device: &str) -> u64 {
        self.devices.get(device).map_or(0, |s| s.generation)
    }

    /// True only if the lease's owner still holds the device at its generation
    pub fn is_current(&self, lease: &Lease) -> bool {
        self.devices.get(&lease.device).is_some_and(|s| {
            s.owner.as_deref() == Some(lease.owner.as_str()) && s.generation == lease.generation
        })
    }

    /// grants an unowned device to `owner``
    pub fn claim(&mut self, device: &str, owner: &str) -> ClaimOutcome {
        let Some(slot) = self.devices.get_mut(device) else {
            return ClaimOutcome::UnknownDevice;
        };
        match slot.owner.clone() {
            None => {
                slot.generation += 1;
                slot.owner = Some(owner.to_string());
                ClaimOutcome::Granted(lease(device, owner, slot.generation))
            }
            Some(current) if current == owner => {
                ClaimOutcome::AlreadyOwned(lease(device, owner, slot.generation))
            }
            Some(current) => ClaimOutcome::Conflict { current },
        }
    }

    /// moves an owned device from `from` to `to`
    pub fn handover(&mut self, device: &str, from: &str, to: &str) -> Result<Lease, String> {
        if from == to {
            return Err("handover target already owns the device".into());
        }
        let slot = self
            .devices
            .get_mut(device)
            .ok_or_else(|| format!("unknown device {device}"))?;
        match slot.owner.clone() {
            Some(current) if current == from => {}
            Some(current) => {
                return Err(format!("{device} is owned by {current}, not {from}"));
            }
            None => return Err(format!("{device} is not owned")),
        }
        slot.generation += 1;
        slot.owner = Some(to.to_string());
        Ok(lease(device, to, slot.generation))
    }

    /// releases a device back to unowned. only the current owner may release
    pub fn release(&mut self, device: &str, owner: &str) -> bool {
        match self.devices.get_mut(device) {
            Some(slot) if slot.owner.as_deref() == Some(owner) => {
                slot.owner = None;
                slot.generation += 1;
                true
            }
            _ => false,
        }
    }
}
