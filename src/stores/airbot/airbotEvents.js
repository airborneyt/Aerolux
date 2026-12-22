import { listen } from '@tauri-apps/api/event';

export function listenEvent(name, fn) {
    return listen(name, e => fn(e.payload));
}