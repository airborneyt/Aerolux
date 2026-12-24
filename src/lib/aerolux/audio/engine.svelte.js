// src/lib/aerolux/audio/engine.svelte.js

// this has one AudioContext and the persistent bus tree for the entire app.
// everything else in the audio subsystem is built on top of this (such as
// sfx playback, ost scheduling)

import { getCurrentWindow } from '@tauri-apps/api/window';
import { settings, saveSetting } from '../../../stores/settings.svelte.js';
import { buildBusTree, teardownBusTree, DEFAULT_BUS_SPEC } from './buses.js';
import { fadeGain } from './fades.js';
import { normaliseSoundSettings, clampVolume, BUS_IDS } from './settings/volume.js';
import { AudioError, AudioErrorType } from './errors.js';
import {
    audioState, setReady, setContextState, setVolumeSnapshot,
    setEnabled as setEnabledState, setActivity,
} from './state.svelte.js';


let ctx = null;
let buses = null;
let initialized = false;
let initPromise = null;

const listeners = new Map();
function emit(event, payload) {
    for (const fn of listeners.get(event) ?? []) {
        try { fn(payload); } catch (err) { console.error(`[audio] listener for "${event}" threw`, err); }
    }
}
export function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => listeners.get(event)?.delete(fn);
}

function reportError(err) {
    console.error('[audio]', err);
    emit('error', err);
}

let sfxInitHook = null;
let ostInitHook = null;
// called once by sfx/manager.js before engine init completes
export function registerSfxModule(hooks) { sfxInitHook = hooks; }
// called once by ost/manager.js before engine init completes
export function registerOstModule(hooks) { ostInitHook = hooks; }

const teardownFns = [];


export function init() {
    if (initPromise) return initPromise;
    initPromise = doInit();
    return initPromise;
}

async function doInit() {
    try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        buses = buildBusTree(ctx, DEFAULT_BUS_SPEC);

        applySoundSettings(normaliseSoundSettings(settings.sound), { instant: true });
        registerLifecycleListeners();
        registerContextRecovery();
        registerGestureUnlock();

        if (sfxInitHook?.preload) await sfxInitHook.preload();
        if (ostInitHook?.start) await ostInitHook.start();

        initialized = true;
        setReady(true);
        setContextState(ctx.state);
        emit('stateChanged', getState());
    } catch (err) {
        reportError(new AudioError(
            AudioErrorType.AUDIO_CONTEXT_RECOVERY_FAILED,
            'Audio engine failed to initialise',
            { cause: err, userVisible: false },
        ));
        setReady(false);
    }
}


function applySoundSettings(sound, { instant = false } = {}) {
    if (!ctx || !buses) return;
    const RAMP = instant ? 0 : 0.05; // short ramp to avoid pops/clicks on slider drags

    for (const id of BUS_IDS) {
        const bus = buses.get(id);
        if (!bus) continue;
        const value = clampVolume(sound[id] ?? 1);
        fadeGain(bus.volumeGain, ctx, { to: value, duration: RAMP });
    }

    // "enabled" mutes the master bus' attenuation stage and not its volume
    const master = buses.get('master');
    if (master) {
        fadeGain(master.attenuationGain, ctx, { to: sound.enabled ? 1 : 0, duration: RAMP });
    }

    setVolumeSnapshot({ master: sound.master, ost: sound.ost, sfx: sound.sfx, notifications: sound.notifications });
    setEnabledState(sound.enabled);
}

const stopSettingsEffect = $effect.root(() => {
    $effect(() => {
        const snapshot = normaliseSoundSettings(settings.sound);
        if (initialized) applySoundSettings(snapshot);
    });
});


export function previewVolume(bus, value) {
    if (!ctx || !buses) return;
    const handle = buses.get(bus);
    if (!handle) return;
    fadeGain(handle.volumeGain, ctx, { to: clampVolume(value), duration: 0 });
}

export function setVolume(bus, value) {
    if (!BUS_IDS.includes(bus)) {
        console.warn(`[audio] setVolume: unknown bus "${bus}"`);
        return;
    }
    saveSetting(`sound.${bus}`, clampVolume(value));
}

export function setSoundEnabled(enabled) {
    saveSetting('sound.enabled', !!enabled);
}


export function getState() {
    return JSON.parse(JSON.stringify(audioState));
}


export function getAudioContext() { return ctx; }
export function getBus(id) { return buses?.get(id) ?? null; }
export function isInitialized() { return initialized; }


function registerLifecycleListeners() {
    const win = getCurrentWindow();

    const unlistenFocus = win.onFocusChanged(({ payload: focused }) => {
        setActivityState(focused ? 'active' : 'background');
    });

    const unlistenResize = win.onResized(async () => {
        try {
            const minimised = await win.isMinimized();
            setActivityState(minimised ? 'minimised' : (audioState.activity === 'background' ? 'background' : 'active'));
        } catch (err) {
            console.warn('[audio] isMinimized() check failed', err);
        }
    });

    Promise.resolve(unlistenFocus).then(fn => teardownFns.push(fn));
    Promise.resolve(unlistenResize).then(fn => teardownFns.push(fn));
}

const BACKGROUND_OST_ATTENUATION = 0.4;

function setActivityState(next) {
    if (audioState.activity === next) return;
    setActivity(next);

    const ostBus = buses?.get('ost');
    if (ctx && ostBus) {
        const target = next === 'background' ? BACKGROUND_OST_ATTENUATION : 1;
        if (next !== 'minimised') {
            fadeGain(ostBus.attenuationGain, ctx, { to: target, duration: 0.3 });
        }
    }

    emit('stateChanged', getState());
}


function registerContextRecovery() {
    if (!ctx) return;
    const onStateChange = () => {
        setContextState(ctx.state);
        if (ctx.state === 'suspended') {
            reportError(new AudioError(AudioErrorType.AUDIO_CONTEXT_SUSPENDED, 'AudioContext suspended', { userVisible: false }));
            ctx.resume().catch(err => {
                reportError(new AudioError(AudioErrorType.AUDIO_CONTEXT_RECOVERY_FAILED, 'Failed to resume AudioContext', { cause: err }));
            });
        }
        emit('stateChanged', getState());
    };
    ctx.addEventListener('statechange', onStateChange);
    teardownFns.push(() => ctx?.removeEventListener('statechange', onStateChange));
}

function registerGestureUnlock() {
    if (!ctx) return;
    const unlock = () => {
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    };
    document.addEventListener('pointerdown', unlock, { once: true, capture: true });
    document.addEventListener('keydown', unlock, { once: true, capture: true });
    teardownFns.push(() => {
        document.removeEventListener('pointerdown', unlock, { capture: true });
        document.removeEventListener('keydown', unlock, { capture: true });
    });
}

// not called anywhere but made for debug purposes

export function destroy() {
    for (const fn of teardownFns.splice(0)) {
        try { fn?.(); } catch { }
    }
    stopSettingsEffect();
    if (buses) teardownBusTree(buses);
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
    ctx = null;
    buses = null;
    initialized = false;
    initPromise = null;
    setReady(false);
}