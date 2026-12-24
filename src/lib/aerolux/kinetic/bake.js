// src/lib/aerolux/kinetic/bake.js
// MAIN ENGINE FILE
// bake samples the composite subgraph over the canvas area covered by
// the project devices
// cache invalidation lives in kinetic.svelte.js

import { compileGraph } from './compileGraph.js';
import { kinetic } from '../../../stores/kinetic.svelte.js';
import { ticksPerSecondForTransport } from './simClock.js';
import { localToCanvas } from './sampleDevice.js';

const DEFAULT_RESOLUTION       = 40;    // legacy fallback grid extent when no devices are known
const DEFAULT_TICK_STEP        = 4;     // matches midiExport.js's default
const MAX_BAKE_CELLS           = 16384; // per-frame sample budget; step grows beyond this


// canvas bounds covered by the bake devices
export function bakeBounds(devices, resolution = DEFAULT_RESOLUTION) {
    const list = Array.isArray(devices) ? devices.filter(Boolean) : [];
    const usable = list.filter(d => d.enabled !== false);
    const chosen = usable.length ? usable : list;
    if (!chosen.length) {
        return { minX: 0, minY: 0, maxX: resolution, maxY: resolution, step: 1 };
    }
    // local board corners in pad-centre coordinates
    const corners = [{ x: -0.5, y: -0.5 }, { x: 9.5, y: -0.5 }, { x: -0.5, y: 9.5 }, { x: 9.5, y: 9.5 }];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const device of chosen) {
        const normalised = {
            ...device,
            position: device.position ?? { x: 0, y: 0 },
            rotation: Number(device.rotation) || 0,
        };
        for (const corner of corners) {
            const p = localToCanvas(corner, normalised);
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
    }
    const b = {
        minX: Math.floor(minX), minY: Math.floor(minY),
        maxX: Math.ceil(maxX), maxY: Math.ceil(maxY),
        step: 1,
    };
    const cellsAt = step =>
        (Math.floor((b.maxX - b.minX) / step) + 1) * (Math.floor((b.maxY - b.minY) / step) + 1);
    while (cellsAt(b.step) > MAX_BAKE_CELLS && b.step < 64) b.step++;
    return b;
}

function gridAxis(min, max, step) {
    const values = [];
    for (let v = min; v <= max; v += step) values.push(v);
    if (!values.length || values[values.length - 1] !== max) values.push(max);
    return values;
}

// limitation: bakes the composite's own subgraph only
export function bakeComposite(instance, resolveField, context = {}, opts = {}) {
    const resolution = opts.resolution ?? DEFAULT_RESOLUTION;
    const totalDuration = opts.totalDuration ?? kinetic.transport.totalDuration;
    const tickStep = opts.tickStep ?? DEFAULT_TICK_STEP;
    const ticksPerSecond = opts.ticksPerSecond
        ?? context.ticksPerSecond
        ?? ticksPerSecondForTransport(kinetic.transport);
    const bounds = opts.bounds ?? bakeBounds(context.devices ?? kinetic.devices, resolution);
    const xs = gridAxis(bounds.minX, bounds.maxX, bounds.step);
    const ys = gridAxis(bounds.minY, bounds.maxY, bounds.step);

    const frames = new Map();
    const subgraph = instance?.subgraph;
    if (!subgraph) return { tickStep, resolution, totalDuration, frames, bounds };

    const compiled = compileGraph(subgraph.nodeInstances, subgraph.wires, context, resolveField);
    const field = compiled.outputs.group ?? null;
    if (!field) return { tickStep, resolution, totalDuration, frames, bounds };

    const isStateful = field.kind === 'stateful';
    const dt = tickStep / ticksPerSecond;

    let stepIndex = 0;
    for (let t = 0; t <= totalDuration; t += tickStep, stepIndex++) {
        if (isStateful) {
            // advance by the tick delta since the previous sample
            field.advance(t === 0 ? 0 : dt, { currentTick: t, ticksPerSecond, _physicsStep: stepIndex });
        }
        const frame = new Map();
        for (const y of ys) {
            for (const x of xs) {
                const rgb = isStateful ? field.sample(x, y) : field.sample(x, y, t);
                if (rgb) frame.set(`${x},${y}`, rgb);
            }
        }
        frames.set(t, frame);
    }

    return { tickStep, resolution, totalDuration, frames, bounds };
}

export function bakedFieldFromCache(cache) {
    const tickKeys = cache?.frames ? [...cache.frames.keys()].sort((a, b) => a - b) : [];
    return {
        kind: 'stateless',
        sample(x, y, t) {
            if (!tickKeys.length) return null;
            const clampedT = Math.max(0, Math.min(cache.totalDuration, t ?? 0));
            // largest cached tick <= clampedT ; constant-until-next-step
            let tick = tickKeys[0];
            for (const k of tickKeys) {
                if (k > clampedT) break;
                tick = k;
            }
            const frame = cache.frames.get(tick);
            if (!frame) return null;
            // nearest cached grid point
            const b = cache.bounds;
            if (b) {
                const step = b.step ?? 1;
                const nearest = (v, min, max) => {
                    const aligned = Math.max(min, Math.min(max,
                        min + Math.round((v - min) / step) * step));
                    // gridAxis always includes the exact max endpoint
                    return Math.abs(v - max) < Math.abs(v - aligned) ? max : aligned;
                };
                return frame.get(`${nearest(x, b.minX, b.maxX)},${nearest(y, b.minY, b.maxY)}`) ?? null;
            }
            return frame.get(`${Math.round(x)},${Math.round(y)}`) ?? null;
        },
    };
}

import { findNearestPaletteIndex } from './paletteSnap.js';
import { newNoteId } from './noteEdit.js';
import { NOTE_PATTERN_VERSION } from './nodes/generators/notePattern.js';

export function bakeCacheToPattern(cache, palette, { maxNotes = 5000 } = {}) {
    const ticks = cache?.frames ? [...cache.frames.keys()].sort((a, b) => a - b) : [];
    const length = Math.max(1, (ticks.length ? ticks[ticks.length - 1] : 0) + (cache?.tickStep ?? 1));
    const notes = [];
    const open = new Map(); // "x,y" -> {start, idx}
    const snapCache = new Map();
    let truncated = false;

    const snap = rgb => {
        const k = (rgb[0] << 12) | (rgb[1] << 6) | rgb[2];
        let v = snapCache.get(k);
        if (v === undefined) { v = findNearestPaletteIndex(rgb, palette); snapCache.set(k, v); }
        return v;
    };
    const flush = (key, end) => {
        const o = open.get(key);
        open.delete(key);
        if (!o || o.idx === 0 || end <= o.start) return;
        if (notes.length >= maxNotes) { truncated = true; return; }
        const [x, y] = key.split(',').map(Number);
        notes.push({
            id: newNoteId(), x, y, startTick: o.start, durationTicks: end - o.start,
            colour: { mode: 'palette', index: o.idx }, velocity: 1,
        });
    };

    for (const t of ticks) {
        const lit = new Set();
        for (const [key, rgb] of cache.frames.get(t)) {
            if (!(rgb[0] | rgb[1] | rgb[2])) continue; // black = unlit
            lit.add(key);
            const idx = snap(rgb);
            const cur = open.get(key);
            if (cur?.idx === idx) continue;
            if (cur) flush(key, t);
            open.set(key, { start: t, idx });
        }
        for (const key of [...open.keys()]) if (!lit.has(key)) flush(key, t);
    }
    for (const key of [...open.keys()]) flush(key, length);

    return { pattern: { version: NOTE_PATTERN_VERSION, length, loop: false, rowDefaults: {}, notes }, truncated };
}
