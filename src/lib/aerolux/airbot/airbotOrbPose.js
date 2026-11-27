// src/lib/aerolux/airbot/airbotOrbPose.js
// composes the components of the orb (including the eyes, body and effect states)

import { softClamp, mergeStrength, dropStretch } from './airbotOrbFluid.js';

const BASE_RX = 0.22;
const BASE_RY = 0.22;
const EXPAND_RADIUS = 0.95;
const MERGED_RX = 0.11;
const MERGED_RY = 0.30;
const DOT_Y = -0.44;

export const NEUTRAL_EYE = Object.freeze({ dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, bright: 1, ring: 0, heart: 0, happy: 0, sad: 0 });
export const NEUTRAL_BODY = Object.freeze({ dx: 0, dy: 0, sx: 1, sy: 1 });
export const NEUTRAL_EFFECT = Object.freeze({ kind: 0, amount: 0, t: 0, dir: [1, 0], w: 0, p: [0, 0, 0] });
export const EFFECT_KINDS = Object.freeze({ none: 0, ripple: 1, spiral: 2, sweep: 3, flower: 4 });
export const NEUTRAL_OVERLAY = Object.freeze({ eyes: [NEUTRAL_EYE, NEUTRAL_EYE], body: NEUTRAL_BODY, effect: NEUTRAL_EFFECT });

const mix = (a, b, t) => a + (b - a) * t;

function shapeParts({ merge, ring, heart, happy, sad }) {
    const cap = Math.max(0, Math.min(1, merge));
    const hrt = Math.max(0, Math.min(1, heart));
    const st = Math.max(0, Math.min(1, ring + happy + sad));
    const dot = Math.max(0, 1 - cap - hrt - st);
    const sum = dot + cap + hrt + st || 1;
    const strokeSum = ring + happy + sad || 1;
    return {
        w: [dot / sum, cap / sum, hrt / sum, st / sum],
        arc: [happy / strokeSum, sad / strokeSum],
    };
}

// side: -1 for the left eye, +1 for the right
// tilt mirrors across the centre line
function composeEye(cur, side, ov, { blink, beat, gaze }) {
    const merge = cur.merge;
    const orb = cur.orb;
    const pulse = 1 + 0.14 * beat * merge;
    const gazeMag = Math.hypot(gaze.x, gaze.y);

    const spacing = cur.spacing * (1 - merge) * (1 - orb * 0.9);
    const lift = cur.lift * (1 - orb);

    let rx = BASE_RX * cur.width * pulse;
    let ry = BASE_RY * cur.height * (1 - 0.55 * blink) * pulse;
    rx = mix(rx, MERGED_RX * pulse, merge);
    ry = mix(ry, MERGED_RY * pulse, merge);
    rx = mix(rx, EXPAND_RADIUS, orb);
    ry = mix(ry, EXPAND_RADIUS, orb);
    rx *= ov.sx;
    ry *= ov.sy;

    const rawC = [side * spacing + gaze.x * 0.06 + ov.dx, lift + gaze.y * 0.06 + ov.dy];
    const c = softClamp(rawC);
    const rot = -side * cur.tilt * Math.PI / 180 + ov.rot;
    const bright = ov.bright * (1 + (0.25 + 0.35 * beat) * merge);
    const happy = Math.max(0, Math.min(1, (cur.happy ?? 0) + ov.happy));
    const sad = Math.max(0, Math.min(1, (cur.sad ?? 0) + ov.sad));
    const parts = shapeParts({ merge, ring: ov.ring, heart: ov.heart, happy, sad });

    return { c, rad: [rx, ry], rot, bright, w: parts.w, arc: parts.arc };
}

// drop physics for the eye
// the area of the eye must remain the same while the shape can change (so the eye can stretch in one direction but counter in another)
function applyVelocity(eye, prevC, dt, prevRot) {
    if (!prevC || !(dt > 0)) return eye;
    const vx = (eye.c[0] - prevC[0]) / dt;
    const vy = (eye.c[1] - prevC[1]) / dt;
    const d = dropStretch(vx, vy);
    const ref = Number.isFinite(prevRot) ? prevRot : eye.rot;
    const k = Math.round((ref - d.angle) / Math.PI);
    const target = d.angle + k * Math.PI;
    return {
        ...eye,
        rad: [eye.rad[0] * d.factor, eye.rad[1] / d.factor],
        rot: eye.rot * (1 - d.blend) + target * d.blend,
    };
}

export function composePose(cur, { blink = 0, beat = 0.5, gaze = { x: 0, y: 0 }, breath = 0, kick = 0, overlay = NEUTRAL_OVERLAY, prev = null, dt = 0 } = {}) {
    // while an effect or shape morph runs, the eyes should hold still and shouldnt blink, gaze, beat or breathe
    const lock = Math.max(0, Math.min(1, overlay.effect?.amount ?? 0));
    const free = 1 - lock;
    blink *= free; beat *= free; breath *= free;
    gaze = { x: gaze.x * free, y: gaze.y * free };
    const ovL = { ...NEUTRAL_EYE, ...(overlay.eyes?.[0] ?? {}) };
    const ovR = { ...NEUTRAL_EYE, ...(overlay.eyes?.[1] ?? {}) };
    const ob = { ...NEUTRAL_BODY, ...(overlay.body ?? {}) };
    const eff = { ...NEUTRAL_EFFECT, ...(overlay.effect ?? {}) };
    const merge = cur.merge;
    const pulse = 1 + 0.14 * beat * merge;

    let eL = composeEye(cur, -1, ovL, { blink, beat, gaze });
    let eR = composeEye(cur, 1, ovR, { blink, beat, gaze });
    eL = applyVelocity(eL, prev?.eyes?.[0]?.c, dt, prev?.eyes?.[0]?.rot);
    eR = applyVelocity(eR, prev?.eyes?.[1]?.c, dt, prev?.eyes?.[1]?.rot);

    const separation = Math.hypot(eR.c[0] - eL.c[0], eR.c[1] - eL.c[1]);

    return {
        eyes: [eL, eR],
        mergeK: mergeStrength(separation),
        dot: { c: [0, DOT_Y], r: MERGED_RX * pulse, bright: merge * (1 + 0.35 * beat) * 1.1 },
        body: {
            dx: ob.dx,
            dy: ob.dy,
            sx: (1 - 0.8 * kick + breath) * ob.sx,
            sy: (1 + kick - breath) * ob.sy,
        },
        effect: { kind: eff.kind, amount: eff.amount, t: eff.t, dir: eff.dir, w: eff.w ?? 0, p: eff.p ?? [0, 0, 0] },
        fill: cur.fill,
        orb: cur.orb,
        glow: cur.glow,
        dim: cur.dim,
        mix: cur.mix,
        desat: cur.desat,
        warn: cur.warn,
        danger: cur.danger,
        bloom: cur.bloom,
        energy: cur.energy,
        speed: cur.speed,
    };
}
