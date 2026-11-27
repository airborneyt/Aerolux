// src/lib/aerolux/airbot/airbotOrbFluid.js
// fluid helpers for the orb's light
//   softClamp: a boundary that gives under pressure and springs back instead of stopping dead
//   smin: smooth union so the two blobs merge like liquid drops (surface tension)
//   mergeStrength: how strongly two blobs pull together as they approach
//   dropStretch: a moving drop stretches along its path and thins across it while keeping the same area

// rubber-band boundary. inside radius (R) the value passes through unchanged, but beyond it
// it approaches R + give asymptotically
export function softClamp([x, y], R = 0.62, give = 0.16) {
    const r = Math.hypot(x, y);
    if (r <= R || r === 0) return [x, y];
    const extra = give * (1 - Math.exp(-(r - R) / give));
    const k = (R + extra) / r;
    return [x * k, y * k];
}

// polynomial smooth minimum. equals min(a, b) when k is 0 and blends smoothly within k
export function smin(a, b, k) {
    if (k <= 1e-6) return Math.min(a, b);
    const h = Math.min(1, Math.max(0, 0.5 + 0.5 * (b - a) / k));
    return b + (a - b) * h - k * h * (1 - h);
}

// surface-tension strength. starts off at zero beyond reach and rises smoothly as two blobs approach
export function mergeStrength(separation, reach = 0.42, strength = 0.12) {
    const t = Math.max(0, 1 - separation / reach);
    return strength * t * t;
}

// a drop moving at speed stretches along its velocity by factor f and thins across it by 1/f
export function dropStretch(vx, vy, { gain = 0.6, max = 0.9, blendAt = 0.6 } = {}) {
    const speed = Math.hypot(vx, vy);
    const factor = 1 + Math.min(max, gain * speed);
    return {
        factor,
        angle: Math.atan2(vy, vx),
        blend: Math.min(1, speed / blendAt),
    };
}