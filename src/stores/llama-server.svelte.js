// src/stores/llama-server.svelte.js
// Statuses mirror Rust ServerStatus (serde lowercase); downloading-* is forwarded as 'starting'.

import { invoke } from '@tauri-apps/api/core';
import { listen }  from '@tauri-apps/api/event';


export const llamaServer = $state({
    status: 'notstarted',

    get ready() { return this.status === 'ready'; },

    get busy()  { return this.status === 'starting'; },

    get failed() { return this.status === 'failed'; },
});


export function setLlamaStatus(airbotPanelStatus) {
    switch (airbotPanelStatus) {
        case 'ready':
            llamaServer.status = 'ready';   break;
        case 'idle':
        case 'stopped':
            llamaServer.status = 'stopped'; break;
        case 'error':
            llamaServer.status = 'failed';  break;
        default:
            llamaServer.status = 'starting'; break;
    }
}


export async function refreshLlamaServerStatus() {
    try {
        const result = await invoke('llama_server_status');
        llamaServer.status = result?.status ?? 'notstarted';
    } catch {
        // command not yet registered during early startup. keep the current status
    }
    return llamaServer.status;
}

let _initialised = false;

export async function initLlamaServerStore() {
    if (_initialised) return;
    _initialised = true;

    await refreshLlamaServerStatus();

    await listen('llama:server-ready', () => {
        llamaServer.status = 'ready';
    });

    await listen('llama:server-failed', () => {
        llamaServer.status = 'failed';
    });

    await listen('llama:server-crashed', () => {
        llamaServer.status = 'failed';
    });

    await listen('llama:server-starting', () => {
        llamaServer.status = 'starting';
    });
 
    await listen('llama:server-stopped', () => {
        llamaServer.status = 'stopped';
    });
}