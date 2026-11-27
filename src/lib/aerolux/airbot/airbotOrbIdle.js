// src/lib/aerolux/airbot/airbotOrbIdle.js
// a library of moves that play at irregular intervals to serve as idle motion for the orb
// notes: anticipation before action, overshoot and settle after it (elastic easings)
// arcs for travel, squash on landing

import { NEUTRAL_EYE, NEUTRAL_BODY, NEUTRAL_EFFECT } from './airbotOrbPose.js';

const A = 0.36;                  // default eye spacing
const JUGGLE_DUR = 3.2;          // seconds
const JUGGLE_BOUNCES = 2;        // each eye bounces this many times
const JUGGLE_H = 0.11;           // height of each throw

const smooth = u => u * u * (3 - 2 * u);
const bell = u => Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
const clamp01 = u => Math.min(1, Math.max(0, u));

export function neutralOverlay() {
    return { eyes: [{ ...NEUTRAL_EYE }, { ...NEUTRAL_EYE }], body: { ...NEUTRAL_BODY }, effect: { ...NEUTRAL_EFFECT } };
}

function overlay({ l = {}, r = {}, body = {}, effect = null } = {}) {
    return {
        eyes: [{ ...NEUTRAL_EYE, ...l }, { ...NEUTRAL_EYE, ...r }],
        body: { ...NEUTRAL_BODY, ...body },
        effect: effect ? { ...NEUTRAL_EFFECT, ...effect } : { ...NEUTRAL_EFFECT },
    };
}

// piecewise keys with smooth interpolation between them for reactions
export function track(t, keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
        const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
        if (t <= t1) return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0));
    }
    return keys[keys.length - 1][1];
}

// juggling math
function juggleBounce(f) {
    const b = bell(f);
    return { y: JUGGLE_H * b, inward: 0.05 * b, sy: 1 - 0.12 * (1 - b) };
}

function juggle(progress) {
    const w = track(progress, [[0, 0], [0.15, 1], [0.85, 1], [1, 0]]);
    const tL = progress * JUGGLE_BOUNCES, tR = tL + 0.5;
    const L = juggleBounce(tL - Math.floor(tL));
    const R = juggleBounce(tR - Math.floor(tR));
    const lx = -A + L.inward * w, ly = L.y * w;
    const rx = A - R.inward * w, ry = R.y * w;
    const lsy = 1 + (L.sy - 1) * w, rsy = 1 + (R.sy - 1) * w;
    return overlay({
        l: { dx: lx + A, dy: ly, sy: lsy },
        r: { dx: rx - A, dy: ry, sy: rsy },
    });
}

// regular moves
const MOVES = {
    juggle: {
        dur: JUGGLE_DUR,
        pose: juggle,
    },
    hop: {
        dur: 1.1,
        pose: u => {
            const crouch = u < 0.15 ? bell(u / 0.15) : 0;
            const flight = u >= 0.15 && u <= 0.85 ? (u - 0.15) / 0.7 : -1;
            const land = u > 0.85 ? bell((u - 0.85) / 0.15) : 0;
            let dy = 0, sy = 1 - 0.10 * crouch - 0.12 * land, sx = 1 + 0.05 * crouch + 0.08 * land;
            if (flight >= 0) {
                dy = -0.10 * 4 * flight * (1 - flight);
                const speed = 1 - 4 * flight * (1 - flight);
                sy = 1 + 0.07 * speed;
                sx = 1 - 0.035 * speed;
            }
            return overlay({ body: { dy, sy, sx } });
        },
    },
    wiggle: {
        dur: 1.0,
        pose: u => {
            const e = 1 - u;
            const w = 0.14 * Math.sin(2 * Math.PI * 2 * u) * e;
            return overlay({ l: { rot: w }, r: { rot: w } });
        },
    },
    curious: {
        dur: 1.8,
        pose: u => {
            const e = Math.pow(bell(u), 0.7);
            return overlay({
                l: { dy: 0.04 * e, sy: 1 + 0.10 * e, bright: 1 + 0.10 * e },
                r: { dy: -0.01 * e },
                body: { dx: 0.035 * e },
            });
        },
    },
    yawn: {
        dur: 2.0,
        pose: u => {
            const e = bell(u);
            return overlay({
                l: { sy: 1 - 0.5 * e, dy: -0.03 * e },
                r: { sy: 1 - 0.5 * e, dy: -0.03 * e },
                body: { sy: 1 + 0.05 * e, dy: 0.02 * e },
            });
        },
    },
    ring: {
        dur: 1.0,
        pose: u => {
            const e = bell(u);
            return overlay({
                l: { ring: e, sx: 1 - 0.1 * e },
                r: { ring: e, sx: 1 - 0.1 * e },
            });
        },
    },
    wink: {
        dur: 1.1,
        pose: u => {
            const w = smooth(clamp01((u - 0.3) * 4)) * (1 - smooth(clamp01((u - 0.6) * 4)));
            return overlay({
                l: { sy: 1 - 0.85 * w },
                r: { bright: 1 + 0.3 * w },
            });
        },
    },
    think: {
        dur: 2.4,
        pose: u => {
            const wobble = Math.sin(2 * Math.PI * 2 * u);
            return overlay({
                l: { dx: -0.05, dy: 0.05, bright: 0.75 + 0.25 * wobble },
                r: { dx: -0.05, dy: 0.05, bright: 1.05 - 0.25 * wobble },
            });
        },
    },
    peek: {
        dur: 1.9,
        pose: u => {
            const e = bell(u);
            return overlay({
                l: { dx: -0.05 * e },
                r: { dx: -0.05 * e },
                body: { dx: -0.09 * e },
            });
        },
    },
    sparkle: {
        dur: 0.7,
        pose: u => {
            const e = bell(u);
            return overlay({
                l: { bright: 1 + 1.0 * e, sy: 1 + 0.1 * e },
                r: { bright: 1 + 1.0 * e, sy: 1 + 0.1 * e },
            });
        },
    },
};

// effect moves
const SPIRAL_DUR = 4.8;
const SPIRAL_R = 0.3;
const MERGE_WINDOW = [[0, 0], [0.22, 1], [0.78, 1], [1, 0]];
const MERGE_HOLD = [[0, 0], [0.12, 1], [0.86, 1], [1, 0]];

// eyes at absolute positions
function eyesAt(lx, ly, rx, ry, l = {}, r = {}, effect = null) {
    return overlay({
        l: { dx: lx + A, dy: ly, ...l },
        r: { dx: rx - A, dy: ry, ...r },
        effect,
    });
}

MOVES.ripple = {
    dur: 4.0,
    pose: u => {
        const e = track(u, MERGE_WINDOW);
        return eyesAt(-A * (1 - e), 0, A * (1 - e), 0,
            { sy: 1 + 0.06 * e }, { sy: 1 + 0.06 * e },
            { kind: 1, amount: e });
    },
};

MOVES.spiral = {
    dur: SPIRAL_DUR,
    pose: u => {
        const e = track(u, MERGE_WINDOW);
        const th = 2 * Math.PI * u;
        const ox = SPIRAL_R * Math.cos(th), oy = SPIRAL_R * Math.sin(th);
        const lx = (1 - e) * -A + e * ox, ly = e * oy;
        const rx = (1 - e) * A - e * ox, ry = -e * oy;
        const tangent = th + Math.PI / 2;
        return eyesAt(lx, ly, rx, ry,
            { rot: tangent * e, sx: 1 + 0.4 * e, sy: 1 - 0.2 * e },
            { rot: tangent * e, sx: 1 + 0.4 * e, sy: 1 - 0.2 * e },
            { kind: 2, amount: e, w: 2 * Math.PI / SPIRAL_DUR });
    },
};

MOVES.sweep = {
    dur: 3.6,
    pose: u => {
        const e = track(u, MERGE_WINDOW);
        const angle = Math.atan2(0.6, 0.8);
        return eyesAt(-A * (1 - e), 0, A * (1 - e), 0,
            { rot: angle * e, sx: 1 + 1.2 * e, sy: 1 - 0.2 * e },
            { rot: angle * e, sx: 1 + 1.2 * e, sy: 1 - 0.2 * e },
            { kind: 3, amount: e, dir: [0.8, 0.6] });
    },
};

MOVES.flower = {
    dur: 4.6,
    pose: u => {
        const e = track(u, MERGE_WINDOW);
        return eyesAt(-A * (1 - e), 0, A * (1 - e), 0,
            { rot: 0.10 * e, sy: 1 + 0.05 * e },
            { rot: -0.10 * e, sy: 1 + 0.05 * e },
            { kind: 4, amount: e });
    },
};

MOVES.heart = {
    dur: 4.0,
    pose: u => {
        const e = track(u, MERGE_WINDOW);
        const beat = 1 + 0.45 * e + 0.07 * e * Math.sin(u * 2 * Math.PI * 4);
        return eyesAt(-A * (1 - e), 0, A * (1 - e), 0,
            { heart: e, sx: beat, sy: beat, bright: 1 + 0.2 * e },
            { heart: e, sx: beat, sy: beat, bright: 1 + 0.2 * e });
    },
};

MOVES.comet = {
    dur: 3.4,
    pose: u => {
        const e = track(u, MERGE_HOLD);
        const hx = -0.45 + 0.9 * u, hy = 0.36 - 0.72 * u;
        const lx = (1 - e) * -A + e * hx, ly = e * hy;
        const rx = (1 - e) * A + e * hx, ry = e * hy;
        const ang = Math.atan2(-0.6, 0.8);
        return eyesAt(lx, ly, rx, ry,
            { rot: ang, sx: 1 + 0.6 * e, sy: 1 - 0.1 * e },
            { rot: ang, sx: 1 + 0.6 * e, sy: 1 - 0.1 * e },
            { kind: 5, amount: e, p: [u, 0, 0] });
    },
};

MOVES.burst = {
    dur: 3.8,
    pose: u => {
        const e = track(u, MERGE_HOLD);
        return eyesAt(-A * (1 - e), 0, A * (1 - e), 0,
            { bright: 1 + 0.4 * e }, { bright: 1 + 0.4 * e },
            { kind: 8, amount: e });
    },
};

// shape morphs
const MORPH = [[0, 0], [0.26, 1], [0.72, 1], [1, 0]];

function morphEyes(m, kind, extra = {}) {
    return eyesAt(-A * (1 - m), 0, A * (1 - m), 0,
        { bright: 1 - 0.85 * m }, { bright: 1 - 0.85 * m },
        { kind, amount: 1, p: [m, 0, 0], ...extra });
}

MOVES.star = {
    dur: 3.6,
    pose: u => morphEyes(track(u, MORPH), 6),
};

MOVES.chevron = {
    dur: 3.8,
    pose: u => morphEyes(track(u, MORPH), 7),
};

export const MOVE_NAMES = Object.freeze(Object.keys(MOVES));
export const EFFECT_MOVES = Object.freeze(['ripple', 'spiral', 'sweep', 'flower', 'heart', 'comet', 'burst', 'star', 'chevron']);

// state reactions
const REACTIONS = {
    happy: {
        dur: 0.75,
        pose: t => overlay({
            body: {
                sy: track(t, [[0, 1], [0.12, 0.94], [0.36, 1.10], [0.55, 0.98], [0.75, 1]]),
                dy: track(t, [[0, 0], [0.12, 0.01], [0.36, -0.05], [0.55, 0.01], [0.75, 0]]),
            },
        }),
    },
    exclaim: {
        dur: 0.5,
        pose: t => overlay({
            body: { sy: track(t, [[0, 1], [0.08, 0.92], [0.22, 1.12], [0.38, 0.97], [0.5, 1]]) },
        }),
    },
    sad: {
        dur: 1.6,
        pose: t => overlay({
            body: {
                dy: track(t, [[0, 0], [0.5, 0.04], [1.1, 0.03], [1.6, 0]]),
                sy: track(t, [[0, 1], [0.5, 0.96], [1.1, 0.96], [1.6, 1]]),
            },
        }),
    },
    burst: {
        dur: 0.35,
        pose: t => overlay({
            body: { sy: track(t, [[0, 1], [0.06, 0.9], [0.18, 1.1], [0.35, 1]]) },
        }),
    },
};

function pickEffect(a, b) {
    if (b.amount > a.amount) return b;
    return a;
}

function mergeOverlays(a, b) {
    const eye = (x, y) => ({
        dx: x.dx + y.dx, dy: x.dy + y.dy,
        sx: x.sx * y.sx, sy: x.sy * y.sy,
        rot: x.rot + y.rot, bright: x.bright * y.bright,
        ring: Math.min(1, x.ring + y.ring), heart: Math.min(1, x.heart + y.heart),
        happy: Math.min(1, (x.happy ?? 0) + (y.happy ?? 0)), sad: Math.min(1, (x.sad ?? 0) + (y.sad ?? 0)),
    });
    return {
        eyes: [eye(a.eyes[0], b.eyes[0]), eye(a.eyes[1], b.eyes[1])],
        body: {
            dx: a.body.dx + b.body.dx, dy: a.body.dy + b.body.dy,
            sx: a.body.sx * b.body.sx, sy: a.body.sy * b.body.sy,
        },
        effect: pickEffect(a.effect ?? NEUTRAL_EFFECT, b.effect ?? NEUTRAL_EFFECT),
    };
}

// director that plays one idle move at a time after a random pause of minGap to maxGap seconds
export function createIdleDirector({ rng = Math.random, minGap = 4, maxGap = 9 } = {}) {
    const gap = () => minGap + rng() * (maxGap - minGap);
    let timer = gap();
    let move = null, moveT = 0;
    let reaction = null, reactT = 0;
    const recent = [];

    const pick = (effectsAllowed) => {
        const pool = MOVE_NAMES.filter(n => !recent.includes(n) && (effectsAllowed || !EFFECT_MOVES.includes(n)));
        const name = pool[Math.floor(rng() * pool.length)];
        recent.push(name);
        if (recent.length > 2) recent.shift();
        return name;
    };

    return {
        get move() { return move; },
        get reaction() { return reaction; },
        play(name) {
            if (!MOVES[name]) return false;
            move = name; moveT = 0;
            recent.push(name);
            if (recent.length > 2) recent.shift();
            return true;
        },
        react(name) {
            if (!REACTIONS[name]) return false;
            move = null;
            reaction = name; reactT = 0;
            return true;
        },
        update(dt, opts = true) {
            const o = typeof opts === 'boolean' ? { idle: opts, reactions: opts, effects: opts } : { idle: true, reactions: true, effects: true, ...opts };
            if (!o.idle) { move = null; timer = gap(); }
            if (!o.reactions) reaction = null;
            let out = neutralOverlay();

            if (!o.idle) {
                // no idle move while disabled
            } else if (move) {
                moveT += dt;
                const m = MOVES[move];
                if (moveT >= m.dur) move = null;
                else {
                    out = mergeOverlays(out, m.pose(moveT / m.dur));
                    if (out.effect.amount > 0) out.effect = { ...out.effect, t: moveT };
                }
            } else {
                timer -= dt;
                if (timer <= 0) { play_(o.effects); timer = gap(); }
            }

            if (o.reactions && reaction) {
                reactT += dt;
                const r = REACTIONS[reaction];
                if (reactT >= r.dur) reaction = null;
                else out = mergeOverlays(out, r.pose(reactT));
            }
            return out;
        },
    };

    function play_(effectsAllowed) {
        const name = pick(effectsAllowed);
        move = name; moveT = 0;
    }
}

// which reaction plays when the orb moves from one status to another
export function reactionFor(prev, next) {
    if (prev === next) return null;
    if (next === 'done') return 'happy';
    if (next === 'needsYou') return 'exclaim';
    if (next === 'error') return 'sad';
    if (next === 'working') return 'burst';
    return null;
}
