// src/lib/aerolux/kinetic/automation.js
// MAIN ENGINE FILE
// resolveParam: direct value, used as-is. integrateParam: rate-like, integrated over time into position/phase. both opt-in per param

export const INTERP_TYPES = ['hold', 'linear', 'easeIn', 'easeOut', 'easeInOut'];

export const INTERP_LABELS = {
    hold:      'Hold',
    linear:    'Linear',
    easeIn:    'Ease In',
    easeOut:   'Ease Out',
    easeInOut: 'Ease In/Out',
};

function easedValueAt(v0, v1, p, interp) {
    const d = v1 - v0;
    switch (interp) {
        case 'hold':      return v0;
        case 'easeIn':    return v0 + p * p * d;
        case 'easeOut':   return v0 + (2 * p - p * p) * d;
        case 'easeInOut': { const e = p * p * (3 - 2 * p); return v0 + e * d; } // classic smoothstep
        default:          return v0 + p * d; // 'linear'
    }
}

function easedIntegral0ToP(v0, v1, P, interp) {
    const d = v1 - v0;
    switch (interp) {
        case 'hold':      return v0 * P;
        case 'easeIn':    return v0 * P + d * (P ** 3) / 3;
        case 'easeOut':   return v0 * P + d * (P ** 2 - (P ** 3) / 3);
        case 'easeInOut': return v0 * P + d * (P ** 3 - (P ** 4) / 2);
        default:          return v0 * P + d * (P ** 2) / 2; // 'linear'
    }
}

// lane breakpoints must be sorted by tick ascending
export function sampleAutomationLane(lane, t, fallback) {
    if (!lane || !lane.length) return fallback;
    if (t <= lane[0].tick) return lane[0].value;
    if (t >= lane[lane.length - 1].tick) return lane[lane.length - 1].value;

    for (let i = 0; i < lane.length - 1; i++) {
        if (t >= lane[i].tick && t <= lane[i + 1].tick) {
            const span = lane[i + 1].tick - lane[i].tick;
            const p = span === 0 ? 0 : (t - lane[i].tick) / span;
            return easedValueAt(lane[i].value, lane[i + 1].value, p, lane[i].interp ?? 'linear');
        }
    }
    return lane[lane.length - 1].value; // unreachable given the bounds checks above, kept defensive
}

export function integrateAutomationLane(lane, t, fallbackRate) {
    if (t <= 0) return 0;
    if (!lane || !lane.length) return fallbackRate * t;

    let acc = 0;
    let prevTick = 0;

    for (let i = 0; i < lane.length; i++) {
        const bp = lane[i];
        const segStart = prevTick;
        const segEnd = Math.min(bp.tick, t);

        if (segEnd > segStart) {
            if (i === 0) {
                // before the first breakpoint: held constant at lane[0].value.
                acc += bp.value * (segEnd - segStart);
            } else {
                const prevBp = lane[i - 1];
                const span = bp.tick - prevBp.tick;
                const P = span === 0 ? 0 : (segEnd - prevBp.tick) / span; // local fraction of this segment reached by `t`
                acc += span * easedIntegral0ToP(prevBp.value, bp.value, P, prevBp.interp ?? 'linear');
            }
        }

        prevTick = bp.tick;
        if (bp.tick >= t) return acc;
    }

    // t is beyond the last breakpoint (held constant at the final value).
    const last = lane[lane.length - 1];
    acc += last.value * (t - last.tick);
    return acc;
}

export function createParamResolver(params, automation) {
    return function resolveParam(key, t) {
        const lane = automation?.[key];
        if (!lane || !lane.length) return params[key];
        return sampleAutomationLane(lane, t, params[key]);
    };
}

export function createParamIntegrator(params, automation) {
    return function integrateParam(key, t) {
        const lane = automation?.[key];
        return integrateAutomationLane(lane, t, params[key]);
    };
}