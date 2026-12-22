// src-tauri/src/airbot_disk.rs
// free disk space on the disk with the most room in mb for airbot eligibility

use sysinfo::Disks;

pub fn disk_available_mb() -> Option<u64> {
    let disks = Disks::new_with_refreshed_list();
    disks
        .iter()
        .map(|d| d.available_space())
        .max()
        .map(|bytes| bytes / 1024 / 1024)
}
