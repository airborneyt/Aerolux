// src/lib/aerolux/kinetic/sharedHelpers.js
// MAIN ENGINE FILE
// small dependency-free helpers used across individual node files under nodes/generators/, nodes/simulation/

/* resolves a palette index to raw 6-bit RGB */
export function resolvePaletteColour(palette, idx) {
    const entry = palette?.[idx];
    if (!entry) return [40, 40, 40];
    return [entry.r, entry.g, entry.b];
}

export function clamp63(v) { return Math.max(0, Math.min(63, Math.round(v))); }

/* colour resolver only; whether a pixel still renders once unlit is caller's job */
export function resolveColourOrGradient(value, context) {
    const v = value ?? { mode: 'palette', index: 8 };

    if (v.mode !== 'gradient') {
        const rgb = resolvePaletteColour(context?.palette, v.index ?? 8);
        return () => rgb;
    }

    const gradientId = v.gradientId ?? 'current';
    const cycleTicks = Math.max(1, v.cycleTicks ?? 96);
    const grey = [40, 40, 40];

    return (t, triggerTick) => {
        const gradResult = context?.gradients?.get(gradientId);
        if (!gradResult?.length) return grey;

        const len = gradResult.length;
        let phase;
        if (v.cycleMode === 'perTrigger' && triggerTick != null) {
            phase = Math.min(1, Math.max(0, (t - triggerTick) / cycleTicks));
        } else {
            phase = (((t % cycleTicks) + cycleTicks) % cycleTicks) / cycleTicks;
        }
        const idx = Math.min(len - 1, Math.floor(phase * len));
        return resolvePaletteColour(context?.palette, gradResult[idx].velocity);
    };
}

export function resolveCycleMode(colourValue) {
    return colourValue?.mode === 'gradient' && colourValue.cycleMode === 'perTrigger'
        ? 'perTrigger' : 'synced';
}

export function resolveCycleOpts(colourValue) {
    if (colourValue?.mode !== 'gradient') return {};
    return {
        cycleTicks: Math.max(1, colourValue.cycleTicks ?? 96),
        holdMode: colourValue.holdMode ?? 'linked',
    };
}

export function createStepAccumulator(stepsPerSecond) {
    const stepDt = 1 / Math.max(0.0001, stepsPerSecond);
    let acc = 0;
    return {
        tick(dt) {
            acc += dt;
            let steps = 0;
            while (acc >= stepDt) { acc -= stepDt; steps++; }
            return steps;
        },
        reset() { acc = 0; },
    };
}

export function createParticleBuffer(resolution, decay) {
    const size = resolution + 1;
    let grid = new Float64Array(size * size);
    const idx = (gx, gy) => gy * size + gx;
    return {
        decayStep() { for (let i = 0; i < grid.length; i++) grid[i] *= decay; },
        deposit(x, y, amount = 1) {
            const gx = Math.round(x), gy = Math.round(y);
            if (gx < 0 || gx >= size || gy < 0 || gy >= size) return;
            const key = idx(gx, gy);
            grid[key] = Math.min(1, grid[key] + amount);
        },
        read(x, y) {
            const gx = Math.round(x), gy = Math.round(y);
            if (gx < 0 || gx >= size || gy < 0 || gy >= size) return null;
            const v = grid[idx(gx, gy)];
            return v > 0.003 ? Math.min(1, v) : null;
        },
    };
}