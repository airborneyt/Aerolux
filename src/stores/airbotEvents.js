import { listen } from '@tauri-apps/api/event';

// Subscribes to a Tauri event and hands the payload to fn. Resolves to an unlisten function.
export function listenEvent(name, fn) {
    return listen(name, e => fn(e.payload));
}