// src/stores/airbot/airbotEvents.js
import { listen } from '@tauri-apps/api/event';

// subscribes to a tauri event and hands the payload to fn
// resolves to an unlisten function
export function listenEvent(name, fn) {
    return listen(name, e => fn(e.payload));
}