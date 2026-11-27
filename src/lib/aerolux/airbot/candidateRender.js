// src/lib/aerolux/airbot/candidateRender.js
// headless preview for one candidate. the UI supplies a real sampler (sampleDeviceFrame + VirtualLP) via opts.sampleFrame; 
// the default samples the canvas output on the 10x10 canvas grid

import { compileShadowGraph } from './shadowGraph.js';

export const PREVIEW_TICKS = [0, 24, 48, 96, 192];
const GRID_MAX = 9;
const STATEFUL_STEP_SECONDS = 1 / 30;

function defaultSampleFrame(field, tick) {
    const pixels = [];
    for (let y = 0; y <= GRID_MAX; y++) {
        for (let x = 0; x <= GRID_MAX; x++) {
            const rgb = field.kind === 'stateful' ? field.sample(x, y) : field.sample(x, y, tick);
            if (rgb) pixels.push({ x, y, rgb });
        }
    }
    return pixels;
}

/**
    compiles a candidate independently and samples its output over a set of ticks

@returns {{ok:boolean, reason?:string, frames:Array<{tick:number, pixels:Array}>, litFraction:number, looksConstant:boolean}}
*/
export function renderCandidatePreview(graph, context, resolveField, { ticks = PREVIEW_TICKS, sampleFrame = defaultSampleFrame } = {}) {
    let compiled;
    try {
        compiled = compileShadowGraph(graph, context, resolveField);
    } catch (err) {
        return { ok: false, reason: err?.message ?? String(err), frames: [], litFraction: 0, looksConstant: true };
    }

    const field = compiled.outputs.canvas ?? Object.values(compiled.outputs)[0] ?? null;
    if (!field) return { ok: true, frames: [], litFraction: 0, looksConstant: true };

    const frames = ticks.map(tick => {
        if (field.kind === 'stateful') field.advance(STATEFUL_STEP_SECONDS, { currentTick: tick });
        return { tick, pixels: sampleFrame(field, tick) };
    });

    const cellsPerFrame = (GRID_MAX + 1) * (GRID_MAX + 1);
    const lit = frames.reduce((sum, f) => sum + f.pixels.length, 0);
    const distinct = new Set(frames.map(f => JSON.stringify(f.pixels)));

    return {
        ok: true,
        frames,
        litFraction: frames.length ? lit / (cellsPerFrame * frames.length) : 0,
        looksConstant: distinct.size <= 1,
    };
}
