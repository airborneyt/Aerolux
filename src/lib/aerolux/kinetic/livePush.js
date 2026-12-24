// src/lib/aerolux/kinetic/livePush.js
// MAIN ENGINE FILE
// own timer, not rAF: rAF throttles when the window is unfocused/minimised and this drives hardware
// coarse diff here; per-pad diff + quantise in rust

import { invoke } from '@tauri-apps/api/core';
import { getDeviceGrid } from './sampleDevice.js';
import { resolveLogoModeForExport } from '../midi-layout.js';
import { createGraphRunner, sampleField } from './graphRunner.js';

export const LIVE_PUSH_RATE_PRESETS = [24, 30, 60, 120, 240, 0]; // 0 = unlimited

let currentRateHz = 60;
let timerId = null;
let getContextFn = null; // supplies buildEngineContext(t)'s result fresh each tick

// per-device resolved address list + last-sent sample, keyed by deviceId
const addressListCache = new Map(); // deviceId -> [{addr,x,y}]
const lastSampleCache  = new Map(); // deviceId -> Uint8Array (last-sent contents)
const scratchSampleCache = new Map(); // deviceId -> Uint8Array (reused per-tick scratch, never sent directly)

// pads currently held at full brightness, keyed by deviceId
const heldAddrs = new Map();

export function setPadHeld(deviceId, addr, held) {
    let set = heldAddrs.get(deviceId);
    if (!set) {
        set = new Set();
        heldAddrs.set(deviceId, set);
    }
    if (held) {
        set.add(addr);
    } else {
        set.delete(addr);
        if (set.size === 0) heldAddrs.delete(deviceId);
    }
}

export function clearHeldPads(deviceId) {
    heldAddrs.delete(deviceId);
}

function intervalMsForRate(hz) {
    return hz > 0 ? Math.max(4, Math.round(1000 / hz)) : 4; // 4ms floor, even for 'unlimited' (240Hz = 4.17ms)
}

export function getLivePushRateHz() { return currentRateHz; }

export function setLivePushRateHz(hz) {
    currentRateHz = hz;
    if (timerId !== null) {
        const ctx = getContextFn;
        stopLivePushDriver();
        startLivePushDriver(ctx);
    }
}

export function resolveDeviceAddresses(logoOrMode) {
    const grid = getDeviceGrid();
    const resolved = resolveLogoModeForExport(grid, logoOrMode ?? 'logo');
    const list = [];
    const seen = new Set();
    for (const cell of resolved) {
        // corner placeholders (sysexPad 0/9) are virtual
        if (cell.sysexPad === null || cell.zone === 'corner') continue;
        const addr = cell.realSysexPad ?? cell.sysexPad;
        if (seen.has(addr)) continue;
        seen.add(addr);
        list.push({ addr, x: cell.x, y: cell.y });
    }
    return list;
}

function getAddresses(deviceId, logoOrMode) {
    let list = addressListCache.get(deviceId);
    if (!list) {
        list = resolveDeviceAddresses(logoOrMode);
        addressListCache.set(deviceId, list);
    }
    return list;
}

// clears cached address list + diff buffer for a device; call on connect/logoOrMode change
export function invalidateDeviceAddresses(deviceId) {
    addressListCache.delete(deviceId);
    lastSampleCache.delete(deviceId);
    scratchSampleCache.delete(deviceId);
}

function buffersEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

// shared compile+advance core
const runner = createGraphRunner();
let lastTickAt = null; // performance.now(), for real elapsed dt (setInterval drifts)

// prevents overlapping invoke() calls
let sendInFlight = false;
let queuedPayload = null;
let lastSendWarnAt = 0;

function sendPayload(payload) {
    sendInFlight = true;
    invoke('kinetic_live_push_batch', { payload })
        .catch((err) => {
            const now = performance.now();
            if (now - lastSendWarnAt >= 5000) {
                lastSendWarnAt = now;
                console.warn('kinetic live push failed', err);
            }
        })
        .finally(() => {
            sendInFlight = false;
            if (queuedPayload) {
                const next = queuedPayload;
                queuedPayload = null;
                sendPayload(next);
            }
        });
}

function driverTick() {
    if (!getContextFn) return;
    const ctx = getContextFn(); // buildEngineContext(t)'s shape. see kinetic.svelte.js
    const connected = ctx.devices.filter(d => d.enabled && d.outputPort && d.outputIndex != null);
    if (!connected.length) return;

    const now = performance.now();
    const realDt = lastTickAt == null ? 0 : (now - lastTickAt) / 1000;
    lastTickAt = now;
    // stateful nodes must freeze while paused
    const dtSeconds = ctx.playing ? realDt : 0;

    const cacheKey = `${ctx.graphVersion}:${ctx.pathKey}`;
    const compiled = runner.tick(ctx.instances, ctx.wires, cacheKey, ctx, dtSeconds);

    // pass 1: fill each device's scratch buffer, collect only changed samples (vs last-sent)
    const changed = [];
    let totalLength = 0;

    for (const device of connected) {
        const field = compiled.outputs[device.id] ?? compiled.outputs.canvas;
        if (!field) continue;

        const addresses = getAddresses(device.id, device.logoOrMode);
        const brightness = device.brightness ?? 1;
        const held = heldAddrs.get(device.id);

        let sample = scratchSampleCache.get(device.id);
        if (!sample || sample.length !== addresses.length * 3) {
            sample = new Uint8Array(addresses.length * 3);
            scratchSampleCache.set(device.id, sample);
        }
        sample.fill(0);

        // per-device transform, computed once per tick (same math as localToCanvas, inlined per pad)
        const rad = (Number(device.rotation) || 0) * Math.PI / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        const centreX = 4.5 + device.position.x;
        const centreY = 4.5 + device.position.y;

        for (let i = 0; i < addresses.length; i++) {
            const { addr, x, y } = addresses[i];
            const base = i * 3;
            if (held?.has(addr)) {
                sample[base]     = 63;
                sample[base + 1] = 63;
                sample[base + 2] = 63;
                continue;
            }
            const dx = x - 4.5;
            const dy = 4.5 - y;
            const canvasX = dx * cos - dy * sin + centreX;
            const canvasY = dx * sin + dy * cos + centreY;
            const rgb = sampleField(field, canvasX, canvasY, ctx.currentTick);
            if (!rgb) continue;
            sample[base]     = Math.max(0, Math.min(63, Math.round(rgb[0] * brightness)));
            sample[base + 1] = Math.max(0, Math.min(63, Math.round(rgb[1] * brightness)));
            sample[base + 2] = Math.max(0, Math.min(63, Math.round(rgb[2] * brightness)));
        }

        const last = lastSampleCache.get(device.id);
        if (last && buffersEqual(last, sample)) continue; // coarse whole-device diff

        changed.push({ device, sample });
        totalLength += 1 + sample.length;
    }

    if (!changed.length) return;

    // pass 2: single preallocation, copy changed scratch samples in, then refresh last-sent cache from scratch
    const payload = new Uint8Array(totalLength);
    let offset = 0;
    for (const { device, sample } of changed) {
        payload[offset] = device.outputIndex;
        offset += 1;
        payload.set(sample, offset);
        offset += sample.length;

        const last = lastSampleCache.get(device.id);
        if (last && last.length === sample.length) {
            last.set(sample);
        } else {
            lastSampleCache.set(device.id, new Uint8Array(sample));
        }
    }

    if (sendInFlight) {
        queuedPayload = payload; // latest wins
        return;
    }
    sendPayload(payload);
}

export function startLivePushDriver(getContext) {
    if (timerId !== null) return;
    getContextFn = getContext;
    timerId = setInterval(driverTick, intervalMsForRate(currentRateHz));
}

export function stopLivePushDriver() {
    if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
        getContextFn = null;
        lastTickAt = null; // avoid a huge dt jump feeding stateful advance() on restart
        queuedPayload = null;
    }
}

export async function pushClearFrame(deviceId, outputIndex, logoOrMode) {
    const addresses = getAddresses(deviceId, logoOrMode);
    const zero = new Uint8Array(addresses.length * 3);
    lastSampleCache.delete(deviceId); // next real tick must not diff away against this
    try {
        await invoke('kinetic_live_push_batch', { payload: new Uint8Array([outputIndex, ...zero]) });
    } catch {
        // device may not actually be receiving yet
    }
}
