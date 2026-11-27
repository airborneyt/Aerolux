// src/lib/aerolux/airbot/airbotOrbSpring.js
// elastic calculation helper

const MAX_STEP = 1 / 120;

export function createSpring(initial, { omega = 5, zeta = 1.0 } = {}) {
    let x = initial, v = 0;
    return {
        get value() { return x; },
        get velocity() { return v; },
        step(target, dt) {
            const span = Math.min(dt, 0.1);
            const n = Math.max(1, Math.ceil(span / MAX_STEP));
            const h = span / n;
            for (let i = 0; i < n; i++) {
                const a = omega * omega * (target - x) - 2 * zeta * omega * v;
                v += a * h;
                x += v * h;
            }
            return x;
        },
        settled(target, eps = 0.002) {
            return Math.abs(target - x) < eps && Math.abs(v) < eps;
        },
    };
}
