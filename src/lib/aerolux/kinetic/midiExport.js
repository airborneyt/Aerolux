// src/lib/aerolux/kinetic/midiExport.js
// delta-encoded: emit only when a pad's palette index changes. palette snap happens here, once. one .mid per device; disk write is KineticPage's job

import { findNearestPaletteIndex } from './paletteSnap.js';
import { resolveLogoModeForExport } from '../midi-layout.js';
import { localToCanvas } from './sampleDevice.js';
import { kinetic } from '../../../stores/kinetic.svelte.js';
import { ticksPerSecondForTransport } from './simClock.js';

/* samples a field at a fixed tick resolution over every cell in a device's local grid, producing a sparse */
export function sampleFieldToNoteOns(field, localCells, opts) {
    return sampleFieldsToNoteOns([{
        id: 'single', field, localCells, device: opts?.device,
        logoOrMode: opts?.logoOrMode,
    }], opts).get('single') ?? [];
}

/* every distinct stateful output advances once per tick before any device samples that tick */
export function sampleFieldsToNoteOns(entries, opts) {
    const {
        totalDuration,
        tickStep = 4,
        palette,
        logoOrMode = 'logo',
    } = opts;
    const ticksPerSecond = opts.ticksPerSecond ?? ticksPerSecondForTransport({
        bpm: opts.bpm ?? kinetic.transport.bpm,
        timeDiv: opts.timeDiv ?? kinetic.transport.timeDiv,
    });
    const prepared = entries.map(entry => ({
        ...entry,
        cells: resolveLogoModeForExport(entry.localCells ?? [], entry.logoOrMode ?? logoOrMode),
        noteOns: [],
        lastIndex: new Map(),
    }));

    let stepIndex = 0;
    for (let t = 0; t < totalDuration; t += tickStep, stepIndex++) {
        const advanced = new Set();
        const dt = t === 0 ? 0 : tickStep / ticksPerSecond;
        const stepContext = { currentTick: t, ticksPerSecond, _physicsStep: stepIndex };
        for (const entry of prepared) {
            if (entry.field?.kind !== 'stateful' || advanced.has(entry.field)) continue;
            entry.field.advance(dt, stepContext);
            advanced.add(entry.field);
        }

        for (const entry of prepared) {
            if (!entry.field) continue;
            for (const cell of entry.cells) {
                if (cell.exportNote == null) continue;
                const point = entry.device ? localToCanvas(cell, entry.device) : cell;
                const rgb = entry.field.kind === 'stateful'
                    ? entry.field.sample(point.x, point.y)
                    : entry.field.sample(point.x, point.y, t);
                const index = rgb ? findNearestPaletteIndex(rgb, palette) : 0;
                if (entry.lastIndex.get(cell.exportNote) === index) continue;
                entry.lastIndex.set(cell.exportNote, index);
                entry.noteOns.push({ absTime: t, noteNum: cell.exportNote, velocity: index });
            }
        }
    }
    // terminate each active palette segment at the first sampled unlit tick
    for (const entry of prepared) {
        const finalTick = Math.ceil(totalDuration / tickStep) * tickStep;
        for (const [noteNum, index] of entry.lastIndex) {
            if (index === 0) continue;
            const lastOn = [...entry.noteOns].reverse().find(ev => ev.noteNum === noteNum && ev.velocity > 0);
            entry.noteOns.push({ absTime: Math.max(lastOn?.absTime + 1 || 1, finalTick), noteNum, velocity: 0 });
        }
    }
    return new Map(prepared.map(entry => [entry.id, entry.noteOns]));
}

export function bakeToMidi(noteOns, timeDiv = 96, bpm = 120, tickStep = 4) {
    const td  = timeDiv || 96;
    const bm  = bpm || 120;
    const evs = [...noteOns].sort((a, b) => a.absTime - b.absTime);
    const trk = [];

    function vl(n) {
        if (n < 128) return [n];
        const buf = [];
        buf.push(n & 0x7F);
        let v = n >> 7;
        while (v > 0) { buf.push((v & 0x7F) | 0x80); v >>= 7; }
        return buf.reverse();
    }

    const us = Math.round(60000000 / bm);
    trk.push(...vl(0), 0xFF, 0x51, 0x03,
        (us >> 16) & 0xFF, (us >> 8) & 0xFF, us & 0xFF);

    let prev = 0;
    let active = new Map();
    for (const ev of evs) {
        if (active.has(ev.noteNum)) {
            const start = active.get(ev.noteNum);
            trk.push(...vl(Math.max(0, ev.absTime - prev)), 0x80, ev.noteNum & 0x7F, 0);
            prev = ev.absTime;
            active.delete(ev.noteNum);
            if (ev.velocity > 0 && ev.absTime === start) {
                trk.push(...vl(1), 0x90, ev.noteNum & 0x7F, ev.velocity & 0x7F);
                prev += 1;
                active.set(ev.noteNum, prev);
                continue;
            }
        }
        if (ev.velocity > 0) {
            trk.push(...vl(Math.max(0, ev.absTime - prev)), 0x90, ev.noteNum & 0x7F, ev.velocity & 0x7F);
            prev = ev.absTime;
            active.set(ev.noteNum, ev.absTime);
        }
    }
    for (const noteNum of active.keys()) trk.push(...vl(0), 0x80, noteNum & 0x7F, 0);
    trk.push(...vl(0), 0xFF, 0x2F, 0x00);

    const tl  = trk.length;
    const hdr = [
        0x4D,0x54,0x68,0x64, 0,0,0,6,
        0,0, 0,1,
        (td >> 8) & 0xFF, td & 0xFF,
    ];
    const th  = [
        0x4D,0x54,0x72,0x6B,
        (tl>>24)&0xFF,(tl>>16)&0xFF,(tl>>8)&0xFF,tl&0xFF,
    ];
    return new Uint8Array([...hdr, ...th, ...trk]);
}

/* full per-device pipeline: pick the device's own dedicated output field if the graph has one, else fall back to the shared canvas field, sample it to delta-encoded note events */
export function exportDeviceToMidi(device, localCells, compiledOutputs, opts) {
    const field = compiledOutputs[device.id] ?? compiledOutputs.canvas ?? null;
    const resolvedOpts = { logoOrMode: device?.logoOrMode ?? 'logo', device, ...opts };
    const noteOns = sampleFieldToNoteOns(field, localCells, resolvedOpts);
    return bakeToMidi(noteOns, opts.timeDiv, opts.bpm, opts.tickStep);
}

export function exportAllDevicesToMidi(devices, gridsByDeviceId, compiledOutputs, opts) {
    const files = new Map();
    for (const device of devices) {
        if (!device.enabled) continue;
        const cells = gridsByDeviceId.get(device.id) ?? gridsByDeviceId.get('__default__') ?? [];
        files.set(device.id, exportDeviceToMidi(device, cells, compiledOutputs, opts));
    }
    return files;
}
