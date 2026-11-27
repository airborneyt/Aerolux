import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { audio } from '../lib/aerolux/audio/index.js';

// Sound per Airbot event. Unknown names are ignored by the sfx player.
const AIRBOT_SOUNDS = {
    start: 'airbot_processing',
    success: 'airbot_success',
    needs_input: 'airbot_needsyou',
    error: 'airbot_error',
};

export function playAirbotSound(kind) {
    const name = AIRBOT_SOUNDS[kind];
    if (name) audio.sfx.play(name);
}

// Skipped while the app has focus: the user can already see Airbot.
export async function notifyAirbot(notice) {
    if (!notice) return;
    if (typeof document !== 'undefined' && document.hasFocus()) return;
    try {
        let granted = await isPermissionGranted();
        if (!granted) granted = (await requestPermission()) === 'granted';
        if (granted) sendNotification({ title: `Airbot: ${notice.title}`, body: notice.body });
    } catch (err) {
        console.warn('Airbot notification not sent:', err);
    }
}