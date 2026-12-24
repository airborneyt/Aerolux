// src/lib/aerolux/launchpad.js
// persisted Launchpad model/firmware overrides

import { invoke } from '@tauri-apps/api/core';
import { settings } from '../../stores/settings.svelte.js';

export async function pushLaunchpadOverrides() {
    const model = settings.launchpad?.model ?? null;
    const firmware = settings.launchpad?.firmware ?? null;
    try {
        await invoke('launchpad_set_model', { model });
        await invoke('launchpad_set_firmware', { firmware });
    } catch (err) {
        console.warn('[launchpad] could not apply saved overrides:', err);
    }
}
