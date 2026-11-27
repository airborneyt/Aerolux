// src/lib/aerolux/airbot/airbotOrbFace.js
// face behaviour for the Airbot orb: per-state targets, blinking, gaze and entry reactions

// eye parameters in orb units. width and height scale the base dot (rx 0.17, ry 0.22).
// tilt is in degrees for the left eye; the right eye mirrors it. lift raises/lowers both
export const FACE = Object.freeze({
    offline:   { orb: 0, fill: 0, width: 1,    height: 0.35, tilt: 0,   lift: -0.02, spacing: 0.36, glow: 0.15, dim: 0.4, merge: 0, happy: 0, sad: 0, blink: 0, gaze: 0, energy: 0.3,  speed: 0,    mix: 0.2,  desat: 1,   warn: 0,   danger: 0,    bloom: 0   },
    idle:      { orb: 0, fill: 0, width: 1,    height: 1,    tilt: 0,   lift: 0,     spacing: 0.36, glow: 0.75, dim: 0,   merge: 0, happy: 0, sad: 0, blink: 1, gaze: 1, energy: 0.9,  speed: 0.3,  mix: 0.3,  desat: 0,   warn: 0,   danger: 0,    bloom: 0   },
    working:   { orb: 1, fill: 1, width: 1,    height: 1,    tilt: 0,   lift: 0,     spacing: 0.36, glow: 1,    dim: 0,   merge: 0, happy: 0, sad: 0, blink: 0, gaze: 0, energy: 1.0,  speed: 0.6,  mix: 0.55, desat: 0,   warn: 0,   danger: 0,    bloom: 0   },
    streaming: { orb: 1, fill: 1, width: 1,    height: 1,    tilt: 0,   lift: 0,     spacing: 0.36, glow: 1,    dim: 0,   merge: 0, happy: 0, sad: 0, blink: 0, gaze: 0, energy: 1.05, speed: 0.45, mix: 0.45, desat: 0,   warn: 0,   danger: 0,    bloom: 0   },
    done:      { orb: 0, fill: 0, width: 1.1,  height: 0.8,  tilt: 0,   lift: 0.05,  spacing: 0.34, glow: 1,    dim: 0,   merge: 0, happy: 1, sad: 0, blink: 1, gaze: 1, energy: 1.05, speed: 0.2,  mix: 0.2,  desat: 0,   warn: 0,   danger: 0,    bloom: 0.6 },
    needsYou:  { orb: 0, fill: 0, width: 1,    height: 1,    tilt: 0,   lift: 0,     spacing: 0.36, glow: 0.9,  dim: 0,   merge: 0, happy: 0, sad: 0, blink: 0, gaze: 0, energy: 0.95, speed: 0.5,  mix: 0.4,  desat: 0,   warn: 0.4, danger: 0,    bloom: 0   },
    stopped:   { orb: 0, fill: 0, width: 0.9,  height: 0.85, tilt: 0,   lift: 0,     spacing: 0.36, glow: 0.45, dim: 0.3, merge: 0, happy: 0, sad: 0, blink: 1, gaze: 1, energy: 0.6,  speed: 0.05, mix: 0.2,  desat: 0.5, warn: 0,   danger: 0,    bloom: 0   },
    error:     { orb: 0, fill: 0, width: 0.9,  height: 1.2,  tilt: -16, lift: -0.06, spacing: 0.36, glow: 0.55, dim: 0.2, merge: 0, happy: 0, sad: 1, blink: 1, gaze: 0, energy: 0.55, speed: 0.05, mix: 0.2,  desat: 0.2, warn: 0,   danger: 0.3,  bloom: 0   },
    sleep:     { orb: 0, fill: 0, width: 1,    height: 1,    tilt: 0,   lift: -0.03, spacing: 0.36, glow: 0.35, dim: 0.5,  merge: 0, happy: 0, sad: 1, blink: 0, gaze: 0, energy: 0.05, speed: 0.15, mix: 0.15, desat: 0.5, warn: 0, danger: 0, bloom: 0   },
});

export function faceFor(status) {
    return FACE[status] ?? FACE.idle;
}

// blinks at random gaps, sometimes twice in quick succession. returns 0 (open) to 1 (shut)
export function createBlinker({ rng = Math.random, minGap = 2.2, maxGap = 5.5, closeS = 0.07, openS = 0.12, doubleChance = 0.15 } = {}) {
    const gap = () => minGap + rng() * (maxGap - minGap);
    let timer = gap();
    let t = -1;
    let double = false;
    let second = false;

    return {
        update(dt, enabled = true) {
            if (!enabled) { t = -1; timer = gap(); second = false; return 0; }
            if (t < 0) {
                timer -= dt;
                if (timer <= 0) { t = 0; double = !second && rng() < doubleChance; }
            } else {
                t += dt;
                if (t >= closeS + openS) {
                    t = -1;
                    if (double && !second) { second = true; timer = 0.16; }
                    else { second = false; timer = gap(); }
                }
            }
            if (t < 0) return 0;
            if (t < closeS) { const k = t / closeS; return k * k * (3 - 2 * k); }
            const k = (t - closeS) / openS;
            return 1 - k * k * (3 - 2 * k);
        },
    };
}

// gaze is either the latest pointer direction, which lingers for a few seconds, or random
// glances at a steady rhythm. output components are in -1..1.
export function createGazeDirector({ rng = Math.random, pointerHoldS = 4, minGlance = 1.5, maxGlance = 4.5 } = {}) {
    let target = { x: 0, y: 0 };
    let pointerAge = Infinity;
    let timer = 0;

    const glance = () => {
        if (rng() < 0.25) return { x: 0, y: 0 };
        const a = rng() * Math.PI * 2;
        const m = 0.5 + rng() * 0.5;
        return { x: Math.cos(a) * m, y: Math.sin(a) * m * 0.8 };
    };

    return {
        setPointer(v) {
            const len = Math.hypot(v.x, v.y);
            const k = len > 1 ? 1 / len : 1;
            target = { x: v.x * k, y: v.y * k };
            pointerAge = 0;
        },
        update(dt, enabled = true) {
            if (!enabled) { target = { x: 0, y: 0 }; return target; }
            pointerAge += dt;
            if (pointerAge > pointerHoldS) {
                timer -= dt;
                if (timer <= 0) {
                    target = glance();
                    timer = minGlance + rng() * (maxGlance - minGlance);
                }
            }
            return target;
        },
        get value() { return target; },
    };
}

// which one-shot reaction plays when the orb moves from one status to another.
export function entryKick(prev, next) {
    if (prev === next) return null;
    if (next === 'done') return 'happy';
    if (next === 'needsYou') return 'exclam';
    if (next === 'error') return 'sad';
    if (next === 'working') return 'burst';
    return null;
}
