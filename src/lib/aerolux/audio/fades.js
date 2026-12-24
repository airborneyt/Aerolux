// src/lib/aerolux/audio/fades.js
const MIN_GAIN = 0.0001; // exponentialRamp can't target exactly 0

export function rampParam(param, ctx, { to, duration, curve = 'equalPower', from } = {}) {
    const now = ctx.currentTime;
    const start = from ?? param.value;
 
    param.cancelScheduledValues(now);

    if (duration <= 0) {
        param.value = to;
        return;
    }
 
    if (curve === 'linear') {
        param.setValueAtTime(start, now);
        param.linearRampToValueAtTime(to, now + duration);
        return;
    }

    // equalPower via exponential ramp (no precomputed Float32Array); snap to 0 at end
    const rampStart = Math.max(start, MIN_GAIN);
    const rampTarget = Math.max(to, MIN_GAIN);
    param.setValueAtTime(rampStart, now);
    param.exponentialRampToValueAtTime(rampTarget, now + duration);
    if (to <= 0) {
        param.setValueAtTime(0, now + duration + 0.001);
    }
}

export function fadeGain(gainNode, ctx, opts) {
    rampParam(gainNode.gain, ctx, opts);
}

// caller must start the new source at/after `outDuration`
export function crossFadeSequential(outgoing, incoming, ctx, { outDuration, inDuration, curve = 'equalPower' }) {
    fadeGain(outgoing, ctx, { to: 0, duration: outDuration, curve });
    rampParam(incoming.gain, ctx, { to: 1, duration: inDuration, curve, from: 0 });
}