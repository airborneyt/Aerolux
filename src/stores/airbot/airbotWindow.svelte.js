// src/stores/airbot/airbotWindow.svelte.js
import { emit, listen } from '@tauri-apps/api/event';
import { WebviewWindow, getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { LogicalSize } from '@tauri-apps/api/dpi';
import { createHostBridge, createRemoteController } from '../../lib/aerolux/airbot/bridgeProtocol.js';
import { airbot, airbotReady, airbotView, attachRemote } from './airbot.svelte.js';

const LABEL = 'airbot';
export const airbotWindow = $state({ detached: false, barHidden: false });
let host = null;

const bus = {
    emit: (name, payload) => emit(name, payload),
    listen: (name, fn) => {
        const unlisten = listen(name, e => fn(e.payload));
        return () => { unlisten.then(u => u()); };
    },
};

export function pushAirbotSnapshot(snap) {
    host?.pushSnapshot(snap);
}

// run stays in the owner window, new window only renders and sends commands
export async function detachAirbot() {
    const existing = await WebviewWindow.getByLabel(LABEL);
    if (existing) { await existing.setFocus(); return; }
    host?.dispose();
    host = createHostBridge({ bus, controller: airbot() });
    const win = new WebviewWindow(LABEL, { url: 'airbot.html', title: 'Airbot', width: 480, height: 720, minWidth: 400, minHeight: 480, transparent: true });
    airbotWindow.detached = true;
    airbotWindow.barHidden = false;
    pushAirbotSnapshot({ ...airbot().snapshot(), modelReady: airbotReady() });
    win.once('tauri://destroyed', () => {
        host?.dispose();
        host = null;
        airbotWindow.detached = false;
    });
}

export function dismissAwayBar() {
    airbotWindow.barHidden = true;
}

export async function redockAirbot() {
    const existing = await WebviewWindow.getByLabel(LABEL);
    await existing?.close();
}

// detached window only
export function attachRemoteWindow() {
    const ctrl = createRemoteController({ bus, onSnapshot: snap => { airbotView.value = snap; } });
    attachRemote(ctrl);
    ctrl.requestSnapshot();
    return ctrl;
}

export async function closeAirbotWindow() {
    await getCurrentWebviewWindow().close();
}

// minimise to a small always-on-top window showing only the orb
const FULL_MIN = { width: 400, height: 480 };
const FULL_DEFAULT = { width: 480, height: 720 };
const PILL = { width: 240, height: 64 };
export const windowMode = $state({ minimised: false, restoreSize: null });

export async function minimiseAirbotWindow() {
    const win = getCurrentWebviewWindow();
    const physical = await win.innerSize();
    const scale = await win.scaleFactor();
    windowMode.restoreSize = { width: physical.width / scale, height: physical.height / scale };
    windowMode.minimised = true;
    await win.setMinSize(new LogicalSize(PILL.width, PILL.height));
    await win.setDecorations(false);
    await win.setResizable(false);
    await win.setAlwaysOnTop(true);
    await win.setShadow(false);
    await win.setSize(new LogicalSize(PILL.width, PILL.height));
}

export async function restoreAirbotWindow() {
    const win = getCurrentWebviewWindow();
    const size = windowMode.restoreSize ?? FULL_DEFAULT;
    windowMode.minimised = false;
    await win.setAlwaysOnTop(false);
    await win.setShadow(true);
    await win.setDecorations(true);
    await win.setResizable(true);
    await win.setMinSize(new LogicalSize(FULL_MIN.width, FULL_MIN.height));
    await win.setSize(new LogicalSize(size.width, size.height));
}

// called by the floating pill whenever its size changes
export async function fitMinimisedWindow(width, height) {
    if (!windowMode.minimised || !width || !height) return;
    const win = getCurrentWebviewWindow();
    await win.setMinSize(new LogicalSize(width, height));
    await win.setSize(new LogicalSize(width, height));
}

// for native window drag used by the pill
export async function dragAirbotWindow() {
    await getCurrentWebviewWindow().startDragging();
}