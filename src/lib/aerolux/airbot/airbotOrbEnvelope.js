// src/lib/aerolux/airbot/airbotOrbEnvelope.js
// for airbot orb interaction intensities

export const ENVELOPE = Object.freeze({
    impulseAttack: 0.05,
    impulseRelease: 0.35,
    impulseHold: 0.18,
    waitAttack: 0.6,
    waitRelease: 1.2,
    waitLevel: 0.55,
});

function follow(value, target, dt, attack, release) {
    const tc = target > value ? attack : release;
    return value + (target - value) * (1 - Math.exp(-dt / tc));
}

export function createActivityEnvelope(cfg = ENVELOPE) {
    let impulse = 0, wait = 0, holdLeft = 0, lastCount = null;
    return {
        update(dt, { waiting = false, impulses = 0 } = {}) {
            if (lastCount === null) lastCount = impulses;
            if (impulses > lastCount) holdLeft = cfg.impulseHold;
            lastCount = Math.min(lastCount, impulses) === impulses && impulses < lastCount ? impulses : Math.max(lastCount, impulses);
            holdLeft = Math.max(0, holdLeft - dt);
            impulse = follow(impulse, holdLeft > 0 ? 1 : 0, dt, cfg.impulseAttack, cfg.impulseRelease);
            wait = follow(wait, waiting ? cfg.waitLevel : 0, dt, cfg.waitAttack, cfg.waitRelease);
            const x = impulse + wait * 0.8;
            return { impulse, wait, level: 1 - Math.exp(-1.6 * x) };
        },
    };
}
